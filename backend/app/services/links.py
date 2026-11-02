"""Links ``[[Nome]]`` entre textos e entidades, e os *backlinks* que eles geram.

Qualquer texto (nota, entrada do diário, decisão...) pode citar uma entidade
escrevendo ``[[Nome]]`` ou ``[[Nome|texto exibido]]``. A cada gravação o servidor
resolve os nomes (pessoas, inclusive por apelido, notas, projetos e metas) e
sincroniza a tabela ``links``. Nomes que não correspondem a nada ficam como
"não encontrados" — nunca criam entidades automaticamente.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import Entity, Link, Person
from app.services.text import clip, normalize

LINK_PATTERN = re.compile(r"\[\[([^\[\]|\n]{1,200})(?:\|([^\[\]\n]{1,200}))?\]\]")
LINKABLE_TYPES = ("person", "note", "project", "goal", "subject")
# Em empate de nomes, pessoas vêm primeiro (é o uso mais comum no Constela).
TYPE_PRIORITY = {"person": 0, "project": 1, "goal": 2, "subject": 3, "note": 4}
TYPE_LABELS = {"person": "Pessoa", "note": "Nota", "project": "Projeto", "goal": "Meta", "subject": "Matéria"}


def entity_href(entity: Entity) -> str:
    return {
        "person": f"/pessoas/{entity.id}",
        "note": f"/notas/{entity.id}",
        "project": f"/projetos/{entity.id}",
        "goal": f"/metas?abrir={entity.id}",
        "subject": f"/estudos?materia={entity.id}",
    }.get(entity.type, "/")


def parse_link_names(text: str | None) -> list[str]:
    """Nomes citados com ``[[...]]``, sem repetição (comparação sem acentos/maiúsculas)."""
    seen: dict[str, str] = {}
    for match in LINK_PATTERN.finditer(text or ""):
        name = match.group(1).strip()
        key = normalize(name)
        if key and key not in seen:
            seen[key] = name
    return list(seen.values())


def _name_index(db: Session) -> dict[str, list[tuple[int, Entity]]]:
    """Nome normalizado → entidades. O primeiro número indica se é nome (0) ou apelido (1)."""
    index: dict[str, list[tuple[int, Entity]]] = {}
    for entity in db.scalars(select(Entity).where(Entity.type.in_(LINKABLE_TYPES))):
        index.setdefault(normalize(entity.name), []).append((0, entity))
        if isinstance(entity, Person):
            for nickname in entity.nicknames or []:
                index.setdefault(normalize(nickname), []).append((1, entity))
    return index


def _resolve(db: Session, names: list[str]) -> tuple[dict[str, Entity], list[str]]:
    index = _name_index(db)
    mapping: dict[str, Entity] = {}
    missing: list[str] = []
    for name in names:
        options = index.get(normalize(name))
        if not options:
            missing.append(name)
            continue
        options.sort(key=lambda item: (item[0], TYPE_PRIORITY.get(item[1].type, 9), -item[1].updated_at.timestamp()))
        mapping[normalize(name)] = options[0][1]
    return mapping, missing


def resolve_names(db: Session, names: list[str]) -> tuple[list[Entity], list[str]]:
    """Entidades citadas e nomes que não correspondem a nenhuma entidade."""
    mapping, missing = _resolve(db, names)
    found: list[Entity] = []
    for entity in mapping.values():
        if entity not in found:
            found.append(entity)
    return found, missing


def link_targets(db: Session, text: str | None) -> tuple[dict[str, dict], list[str]]:
    """Para exibir o texto: nome citado (normalizado) → entidade, e nomes não encontrados."""
    mapping, missing = _resolve(db, parse_link_names(text))
    return {name: entity_ref(entity) for name, entity in mapping.items()}, missing


def sync_links(db: Session, source_type: str, source_id: str, text: str | None) -> tuple[list[Entity], list[str]]:
    """Atualiza os links de um texto. Retorna (entidades citadas, nomes não encontrados)."""
    targets, missing = resolve_names(db, parse_link_names(text))
    targets = [t for t in targets if t.id != source_id]  # uma nota não é backlink de si mesma
    wanted = {t.id for t in targets}
    current = {
        link.target_id: link
        for link in db.scalars(select(Link).where(Link.source_type == source_type, Link.source_id == source_id))
    }
    for target_id, link in current.items():
        if target_id not in wanted:
            db.delete(link)
    for target in targets:
        if target.id not in current:
            db.add(Link(source_type=source_type, source_id=source_id, target_id=target.id))
    db.flush()
    return targets, missing


def clear_links(db: Session, source_type: str, source_id: str) -> None:
    db.execute(delete(Link).where(Link.source_type == source_type, Link.source_id == source_id))


def linked_entities(db: Session, source_type: str, source_id: str) -> list[Entity]:
    ids = db.scalars(select(Link.target_id).where(Link.source_type == source_type, Link.source_id == source_id)).all()
    entities = [e for i in ids if (e := db.get(Entity, i)) is not None]
    return sorted(entities, key=lambda e: normalize(e.name))


def entity_ref(entity: Entity) -> dict:
    return {
        "id": entity.id,
        "type": entity.type,
        "type_label": TYPE_LABELS.get(entity.type, entity.type),
        "name": entity.name,
        "href": entity_href(entity),
    }


# ---------------------------------------------------------------- backlinks
@dataclass(frozen=True)
class SourceInfo:
    title: str
    text: str
    href: str
    date: str | None = None


BacklinkDescriber = Callable[[Session, str], SourceInfo | None]
BACKLINK_DESCRIBERS: dict[str, tuple[str, BacklinkDescriber]] = {}


def register_backlink_source(source_type: str, label: str, describer: BacklinkDescriber) -> None:
    BACKLINK_DESCRIBERS[source_type] = (label, describer)


def _snippet(text: str, names: list[str], width: int = 90) -> str:
    """Trecho do texto em volta da primeira citação ``[[...]]`` da entidade."""
    wanted = {normalize(n) for n in names}
    for match in LINK_PATTERN.finditer(text):
        if normalize(match.group(1)) in wanted:
            start = max(0, match.start() - width)
            end = min(len(text), match.end() + width)
            piece = text[start:end].replace("\n", " ").strip()
            return ("…" if start else "") + piece + ("…" if end < len(text) else "")
    return clip(text.replace("\n", " "), width * 2)


def backlinks(db: Session, target: Entity) -> list[dict]:
    names = [target.name, *((target.nicknames or []) if isinstance(target, Person) else [])]
    items = []
    for link in db.scalars(select(Link).where(Link.target_id == target.id).order_by(Link.created_at.desc())):
        entry = BACKLINK_DESCRIBERS.get(link.source_type)
        if entry is None:
            continue
        label, describer = entry
        info = describer(db, link.source_id)
        if info is None:
            continue
        items.append(
            {
                "source_type": link.source_type,
                "type_label": label,
                "id": link.source_id,
                "title": info.title,
                "snippet": _snippet(info.text, names),
                "href": info.href,
                "date": info.date,
            }
        )
    return items


# ------------------------------------------------------------ autocompletar
def lookup(db: Session, query: str, limit: int = 8, types: tuple[str, ...] = LINKABLE_TYPES) -> list[dict]:
    """Entidades para o autocompletar de ``[[``: começo do nome primeiro, depois contém."""
    term = normalize(query)
    scored = []
    for entity in db.scalars(select(Entity).where(Entity.type.in_(types))):
        names = [entity.name, *((entity.nicknames or []) if isinstance(entity, Person) else [])]
        normalized = [normalize(n) for n in names]
        if not term:
            rank = 2
        elif any(n.startswith(term) for n in normalized):
            rank = 0
        elif any(term in n for n in normalized):
            rank = 1
        else:
            continue
        scored.append((rank, TYPE_PRIORITY.get(entity.type, 9), normalize(entity.name), entity))
    scored.sort(key=lambda item: item[:3])
    return [entity_ref(entity) for *_, entity in scored[:limit]]
