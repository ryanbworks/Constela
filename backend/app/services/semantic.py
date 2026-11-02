"""Busca semântica com embeddings locais (Ollama) e índice vetorial em memória.

Como funciona:

1. Cada tipo de item indexável registra uma *fonte* (``register_source``): como obter
   o texto de cada item, como descrevê-lo na interface e quais modelos ORM, quando
   alterados, exigem reindexação.
2. O indexador (``reindex``) compara o hash de cada texto com o que já está na tabela
   ``embeddings`` e só pede ao Ollama vetores para o que mudou. Itens apagados perdem
   o vetor na mesma transação (exclusão definitiva) e órfãos são limpos a cada rodada.
3. A busca (``search``) carrega os vetores do modelo atual em uma matriz NumPy
   (normalizada, em cache até o índice mudar) e ordena por similaridade de cosseno.

Nada aqui é obrigatório: sem o modelo de embeddings instalado, ``search`` devolve uma
lista vazia e o Constela continua usando apenas a busca por palavras-chave.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
from collections import Counter
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from datetime import datetime
from itertools import chain
from typing import Any

import numpy as np
from sqlalchemy import delete, event, func, select
from sqlalchemy.orm import Session

from app.database import SessionLocal, utcnow
from app.models import Embedding
from app.services.ai_settings import AISettings, get_ai_settings
from app.services.ollama import AIError, get_client
from app.services.text import clip

log = logging.getLogger("segundo_cerebro.semantic")

# Textos muito longos são cortados: o começo costuma carregar o assunto principal.
MAX_CHARS = 2000
BATCH_SIZE = 16
# Abaixo disso, a semelhança costuma ser coincidência de vocabulário genérico.
MIN_SCORE = 0.45
# Espera alguns segundos após uma gravação para juntar várias alterações seguidas.
DEBOUNCE_SECONDS = 4


# ------------------------------------------------------------------- fontes
@dataclass(frozen=True)
class Described:
    title: str
    snippet: str
    href: str
    date: str | None = None


@dataclass(frozen=True)
class Source:
    owner_type: str
    label: str
    model: type
    texts: Callable[[Session], Iterable[tuple[str, str]]]
    describe: Callable[[Session, Any], Described]
    watch: tuple[type, ...] = ()


SOURCES: dict[str, Source] = {}


def register_source(
    owner_type: str,
    label: str,
    model: type,
    texts: Callable[[Session], Iterable[tuple[str, str]]],
    describe: Callable[[Session, Any], Described],
    watch: tuple[type, ...] = (),
) -> None:
    SOURCES[owner_type] = Source(owner_type, label, model, texts, describe, (model, *watch))


def _watched_classes() -> tuple[type, ...]:
    return tuple({cls for source in SOURCES.values() for cls in source.watch})


def _source_for_instance(obj: Any) -> Source | None:
    for source in SOURCES.values():
        if isinstance(obj, source.model):
            return source
    return None


# ------------------------------------------------------------- utilidades
def content_hash(model: str, text: str) -> str:
    return hashlib.sha256(f"{model}\n{text}".encode("utf-8")).hexdigest()


def _with_prefix(model: str, text: str, kind: str) -> str:
    """Modelos da família nomic-embed esperam prefixos de tarefa."""
    if "nomic" in model.lower():
        return f"search_{kind}: {text}"
    return text


def _pack(vector: Iterable[float]) -> tuple[bytes, int]:
    arr = np.asarray(list(vector), dtype=np.float32)
    norm = float(np.linalg.norm(arr))
    if norm > 0:
        arr = arr / norm
    return arr.astype("<f4").tobytes(), int(arr.shape[0])


def model_installed(model: str, installed: list[str]) -> bool:
    return model in installed or f"{model}:latest" in installed


# --------------------------------------------------------- estado do índice
@dataclass
class IndexState:
    running: bool = False
    last_run: datetime | None = None
    last_error: str | None = None
    last_indexed: int = 0


STATE = IndexState()
_lock: asyncio.Lock | None = None
_loop: asyncio.AbstractEventLoop | None = None
_wake: asyncio.Event | None = None


def _get_lock() -> asyncio.Lock:
    global _lock
    if _lock is None:
        _lock = asyncio.Lock()
    return _lock


def request_reindex() -> None:
    """Agenda uma rodada do indexador (seguro para chamar de qualquer thread)."""
    if _loop is not None and _wake is not None and not _loop.is_closed():
        _loop.call_soon_threadsafe(_wake.set)


def _wanted_texts(db: Session) -> dict[tuple[str, str], str]:
    wanted: dict[tuple[str, str], str] = {}
    for source in SOURCES.values():
        for owner_id, text in source.texts(db):
            text = clip((text or "").strip(), MAX_CHARS)
            if text:
                wanted[(source.owner_type, owner_id)] = text
    return wanted


async def reindex(settings: AISettings, *, rebuild: bool = False) -> int:
    """Gera vetores para itens novos ou alterados. Retorna quantos foram processados."""
    model = settings.embed_model
    async with _get_lock():
        STATE.running = True
        STATE.last_error = None
        processed = 0
        try:
            with SessionLocal() as db:
                if rebuild:
                    db.execute(delete(Embedding))
                existing = {
                    (row.owner_type, row.owner_id): row.content_hash
                    for row in db.execute(select(Embedding.owner_type, Embedding.owner_id, Embedding.content_hash))
                }
                wanted = _wanted_texts(db)
                orphans = [key for key in existing if key not in wanted]
                for owner_type, owner_id in orphans:
                    db.execute(
                        delete(Embedding).where(Embedding.owner_type == owner_type, Embedding.owner_id == owner_id)
                    )
                db.commit()
            todo = [(key, text) for key, text in wanted.items() if existing.get(key) != content_hash(model, text)]
            client = get_client(settings)
            for start in range(0, len(todo), BATCH_SIZE):
                chunk = todo[start : start + BATCH_SIZE]
                vectors = await client.embed([_with_prefix(model, text, "document") for _, text in chunk], model)
                with SessionLocal() as db:
                    for ((owner_type, owner_id), text), vector in zip(chunk, vectors):
                        source = SOURCES.get(owner_type)
                        # O item pode ter sido apagado enquanto o modelo trabalhava.
                        if source is None or db.get(source.model, owner_id) is None:
                            continue
                        blob, dim = _pack(vector)
                        row = db.scalar(
                            select(Embedding).where(Embedding.owner_type == owner_type, Embedding.owner_id == owner_id)
                        )
                        if row is None:
                            row = Embedding(owner_type=owner_type, owner_id=owner_id)
                            db.add(row)
                        row.model, row.dim, row.vector = model, dim, blob
                        row.content_hash = content_hash(model, text)
                        row.updated_at = utcnow()
                    db.commit()
                processed += len(chunk)
        except AIError as exc:
            STATE.last_error = str(exc)
            log.warning("Indexação semântica interrompida: %s", exc)
        finally:
            STATE.running = False
            STATE.last_run = utcnow()
            STATE.last_indexed = processed
        return processed


# ------------------------------------------------------------ índice vetorial
@dataclass
class _Matrix:
    key: tuple
    owners: list[tuple[str, str]] = field(default_factory=list)
    matrix: np.ndarray | None = None
    position: dict[tuple[str, str], int] = field(default_factory=dict)


_cache: dict[str, _Matrix] = {}


def _matrix(db: Session, model: str) -> _Matrix:
    key = tuple(
        db.execute(
            select(func.count(), func.max(Embedding.updated_at)).where(Embedding.model == model)
        ).one()
    )
    cached = _cache.get(model)
    if cached is not None and cached.key == key:
        return cached
    rows = db.execute(
        select(Embedding.owner_type, Embedding.owner_id, Embedding.vector, Embedding.dim).where(Embedding.model == model)
    ).all()
    entry = _Matrix(key=key)
    if rows:
        dim = Counter(row.dim for row in rows).most_common(1)[0][0]
        rows = [row for row in rows if row.dim == dim]
        entry.owners = [(row.owner_type, row.owner_id) for row in rows]
        entry.matrix = np.frombuffer(b"".join(row.vector for row in rows), dtype="<f4").reshape(len(rows), dim)
        entry.position = {owner: i for i, owner in enumerate(entry.owners)}
    _cache[model] = entry
    return entry


@dataclass(frozen=True)
class Hit:
    owner_type: str
    owner_id: str
    score: float


def _rank(
    entry: _Matrix,
    query: np.ndarray,
    *,
    types: set[str] | None,
    exclude: set[tuple[str, str]],
    limit: int,
    min_score: float,
) -> list[Hit]:
    if entry.matrix is None or query.shape[0] != entry.matrix.shape[1]:
        return []
    scores = entry.matrix @ query
    hits: list[Hit] = []
    for index in np.argsort(-scores):
        score = float(scores[index])
        if score < min_score:
            break
        owner = entry.owners[index]
        if (types and owner[0] not in types) or owner in exclude:
            continue
        hits.append(Hit(owner[0], owner[1], round(score, 4)))
        if len(hits) >= limit:
            break
    return hits


async def search(
    db: Session,
    settings: AISettings,
    query: str,
    *,
    types: Iterable[str] | None = None,
    limit: int = 8,
    min_score: float = MIN_SCORE,
    exclude: Iterable[tuple[str, str]] = (),
) -> list[Hit]:
    """Itens mais parecidos com ``query`` em significado. Vazio se a busca semântica estiver indisponível."""
    if not settings.semantic_enabled or not query.strip():
        return []
    entry = _matrix(db, settings.embed_model)
    if entry.matrix is None:
        return []
    try:
        vectors = await get_client(settings).embed(
            [_with_prefix(settings.embed_model, clip(query, MAX_CHARS), "query")], settings.embed_model
        )
    except AIError:
        return []
    vector = np.asarray(vectors[0], dtype=np.float32)
    norm = float(np.linalg.norm(vector))
    if norm == 0:
        return []
    return _rank(entry, vector / norm, types=set(types) if types else None, exclude=set(exclude), limit=limit, min_score=min_score)


def related(
    db: Session,
    settings: AISettings,
    owner_type: str,
    owner_id: str,
    *,
    types: Iterable[str] | None = None,
    limit: int = 5,
    min_score: float = MIN_SCORE,
) -> list[Hit]:
    """Itens parecidos com um item já indexado (usa o vetor guardado, sem chamar a IA)."""
    if not settings.semantic_enabled:
        return []
    entry = _matrix(db, settings.embed_model)
    position = entry.position.get((owner_type, owner_id))
    if entry.matrix is None or position is None:
        return []
    return _rank(
        entry,
        entry.matrix[position],
        types=set(types) if types else None,
        exclude={(owner_type, owner_id)},
        limit=limit,
        min_score=min_score,
    )


def describe_hits(db: Session, hits: Iterable[Hit]) -> list[dict]:
    """Converte resultados em itens prontos para a interface (título, trecho e link)."""
    items = []
    for hit in hits:
        source = SOURCES.get(hit.owner_type)
        obj = db.get(source.model, hit.owner_id) if source else None
        if source is None or obj is None:
            continue
        info = source.describe(db, obj)
        items.append(
            {
                "type": hit.owner_type,
                "type_label": source.label,
                "id": hit.owner_id,
                "score": hit.score,
                "title": info.title,
                "snippet": info.snippet,
                "href": info.href,
                "date": info.date,
            }
        )
    return items


# ------------------------------------------------------------------ status
def index_status(db: Session, settings: AISettings) -> dict:
    model = settings.embed_model
    indexed = dict(
        db.execute(
            select(Embedding.owner_type, func.count()).where(Embedding.model == model).group_by(Embedding.owner_type)
        ).all()
    )
    by_type = {}
    for source in SOURCES.values():
        total = sum(1 for _, text in source.texts(db) if (text or "").strip())
        by_type[source.owner_type] = {
            "label": source.label,
            "indexed": min(indexed.get(source.owner_type, 0), total),
            "total": total,
        }
    return {
        "enabled": settings.semantic_enabled,
        "model": model,
        "indexed": sum(v["indexed"] for v in by_type.values()),
        "total": sum(v["total"] for v in by_type.values()),
        "by_type": by_type,
        "running": STATE.running,
        "last_run": STATE.last_run,
        "last_error": STATE.last_error,
    }


# ------------------------------------------------------- indexação contínua
async def background_loop(interval_seconds: int) -> None:
    """Reindexa logo após gravações (com pequena espera) e, por segurança, periodicamente."""
    global _loop, _wake
    _loop = asyncio.get_running_loop()
    _wake = asyncio.Event()
    _wake.set()
    while True:
        try:
            await asyncio.wait_for(_wake.wait(), timeout=interval_seconds)
        except TimeoutError:
            pass
        await asyncio.sleep(DEBOUNCE_SECONDS)
        _wake.clear()
        try:
            with SessionLocal() as db:
                settings = get_ai_settings(db)
            if not settings.semantic_enabled:
                continue
            installed = await get_client(settings).installed_models()
            if not model_installed(settings.embed_model, installed):
                STATE.last_error = (
                    f"Modelo de embeddings '{settings.embed_model}' não encontrado. "
                    f"Execute: ollama pull {settings.embed_model}"
                )
                continue
            await reindex(settings)
        except Exception:  # pragma: no cover - nunca derrubar o servidor por causa do índice
            log.exception("Falha na indexação semântica")


# ----------------------------------------------- rastreamento de alterações
@event.listens_for(Session, "after_flush")
def _track_changes(session: Session, _context) -> None:
    watched = _watched_classes()
    if not watched:
        return
    changed = False
    for obj in chain(session.new, session.dirty, session.deleted):
        if isinstance(obj, watched):
            changed = True
            break
    for obj in session.deleted:
        source = _source_for_instance(obj)
        if source is not None and isinstance(obj, source.model):
            # Exclusão definitiva: o vetor some na mesma transação do item.
            session.connection().execute(
                delete(Embedding).where(Embedding.owner_type == source.owner_type, Embedding.owner_id == obj.id)
            )
    if changed:
        session.info["semantic_dirty"] = True


@event.listens_for(Session, "after_commit")
def _after_commit(session: Session) -> None:
    if session.info.pop("semantic_dirty", False):
        request_reindex()


@event.listens_for(Session, "after_rollback")
def _after_rollback(session: Session) -> None:
    session.info.pop("semantic_dirty", None)
