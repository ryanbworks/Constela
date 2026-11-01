"""Integra notas, diário e perfil "Eu" à busca semântica, aos backlinks e ao chat.

Importado na inicialização da aplicação. Cada tipo de item informa:

- o texto que o representa na busca por significado;
- como aparece em "mencionado em" (backlinks);
- como vira um fato citável ``[F1]`` no contexto da IA.
"""

from __future__ import annotations

from collections.abc import Iterator

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import JournalEntry, Note
from app.services.ai_context import _Builder, register_context_provider, register_fact_renderer
from app.services.dates import resolve_date
from app.services.links import SourceInfo, register_backlink_source
from app.services.self_profile import get_self_profile, profile_lines
from app.services.semantic import Described, register_source
from app.services.text import clip, contains_term, normalize

NOTE_KIND_LABELS = {"note": "Nota", "idea": "Ideia", "reference": "Referência", "reflection": "Reflexão"}
FACT_CHARS = 500
MAX_KEYWORD_NOTES = 4
MAX_KEYWORD_ENTRIES = 3


def _day_br(day) -> str:
    return day.strftime("%d/%m/%Y")


# ------------------------------------------------------------------ notas
def note_text(note: Note) -> str:
    tags = f" Etiquetas: {', '.join(note.tags)}." if note.tags else ""
    return f"{NOTE_KIND_LABELS.get(note.kind, 'Nota')}: {note.name}.{tags} {note.body or ''}"


def _note_texts(db: Session) -> Iterator[tuple[str, str]]:
    for note in db.scalars(select(Note)):
        yield note.id, note_text(note)


def _describe_note(_db: Session, note: Note) -> Described:
    excerpt = clip(" ".join((note.body or "").split()), 120)
    return Described(
        title=note.name,
        snippet=excerpt or NOTE_KIND_LABELS.get(note.kind, "Nota"),
        href=f"/notas/{note.id}",
        date=note.updated_at.date().isoformat(),
    )


def _note_backlink(db: Session, note_id: str) -> SourceInfo | None:
    note = db.get(Note, note_id)
    if note is None:
        return None
    return SourceInfo(title=note.name, text=note.body or "", href=f"/notas/{note.id}", date=note.updated_at.date().isoformat())


def render_note(builder: _Builder, db: Session, note_id: str) -> None:
    note = db.get(Note, note_id)
    if note is None:
        return
    tags = f" (etiquetas: {', '.join(note.tags)})" if note.tags else ""
    label = NOTE_KIND_LABELS.get(note.kind, "Nota")
    body = clip(" ".join((note.body or "").split()), FACT_CHARS)
    builder.add(f"note:{note.id}", f"{label} “{note.name}”{tags}: \"{body}\"")


# ----------------------------------------------------------------- diário
def journal_text(entry: JournalEntry) -> str:
    prompt = f" Pergunta: {entry.prompt}." if entry.prompt else ""
    return f"Diário de {_day_br(entry.day)}.{prompt} {entry.content or ''}"


def _journal_texts(db: Session) -> Iterator[tuple[str, str]]:
    for entry in db.scalars(select(JournalEntry)):
        if (entry.content or "").strip():
            yield entry.id, journal_text(entry)


def _describe_journal(_db: Session, entry: JournalEntry) -> Described:
    return Described(
        title=f"Diário de {_day_br(entry.day)}",
        snippet=clip(" ".join((entry.content or "").split()), 120),
        href=f"/diario?dia={entry.day.isoformat()}",
        date=entry.day.isoformat(),
    )


def _journal_backlink(db: Session, entry_id: str) -> SourceInfo | None:
    entry = db.get(JournalEntry, entry_id)
    if entry is None:
        return None
    return SourceInfo(
        title=f"Diário de {_day_br(entry.day)}",
        text=entry.content or "",
        href=f"/diario?dia={entry.day.isoformat()}",
        date=entry.day.isoformat(),
    )


def render_journal(builder: _Builder, db: Session, entry_id: str) -> None:
    entry = db.get(JournalEntry, entry_id)
    if entry is None:
        return
    feelings = []
    if entry.mood:
        feelings.append(f"humor {entry.mood}/5")
    if entry.energy:
        feelings.append(f"energia {entry.energy}/5")
    extra = f" ({', '.join(feelings)})" if feelings else ""
    content = clip(" ".join((entry.content or "").split()), FACT_CHARS)
    builder.add(f"journal:{entry.id}", f"Diário do usuário em {_day_br(entry.day)}{extra}: \"{content}\"")


# --------------------------------------------------- provedores do contexto
def _keyword_rank(items, words: list[str], limit: int):
    scored = []
    for item in items:
        score = sum(1 for w in words if contains_term(item.search_text, w))
        if score:
            scored.append((score, item.updated_at, item))
    scored.sort(key=lambda entry: (entry[0], entry[1]), reverse=True)
    return [item for *_, item in scored[:limit]]


def notes_provider(builder: _Builder, db: Session, _question: str, words: list[str]) -> None:
    if not words:
        return
    candidates = db.scalars(
        select(Note).where(Note.archived.is_(False), or_(*[Note.search_text.contains(w) for w in words])).limit(100)
    ).all()
    for note in _keyword_rank(candidates, words, MAX_KEYWORD_NOTES):
        render_note(builder, db, note.id)


JOURNAL_HINTS = ("diario", "escrevi", "anotei", "senti", "sentindo", "humor", "dia ")


def journal_provider(builder: _Builder, db: Session, question: str, words: list[str]) -> None:
    normalized = normalize(question)
    if any(hint in normalized for hint in JOURNAL_HINTS) and (day := resolve_date(question)):
        entry = db.scalar(select(JournalEntry).where(JournalEntry.day == day))
        if entry is not None:
            render_journal(builder, db, entry.id)
    if not words:
        return
    candidates = db.scalars(
        select(JournalEntry).where(or_(*[JournalEntry.search_text.contains(w) for w in words])).limit(100)
    ).all()
    for entry in _keyword_rank(candidates, words, MAX_KEYWORD_ENTRIES):
        render_journal(builder, db, entry.id)


FIRST_PERSON = {"eu", "meu", "minha", "meus", "minhas", "mim", "comigo"}
SELF_TOPICS = ("valores", "missao", "proposito", "pontos fortes", "forcas", "desenvolver", "quem sou")


def self_provider(builder: _Builder, db: Session, question: str, _words: list[str]) -> None:
    normalized = normalize(question)
    if not (FIRST_PERSON & set(normalized.split()) or any(t in normalized for t in SELF_TOPICS)):
        return
    for index, line in enumerate(profile_lines(get_self_profile(db))):
        builder.add(f"self:{index}", line)


# --------------------------------------------------------------- registro
register_source("note", "Nota", Note, _note_texts, _describe_note)
register_source("journal", "Diário", JournalEntry, _journal_texts, _describe_journal)
register_backlink_source("note", "Nota", _note_backlink)
register_backlink_source("journal", "Diário", _journal_backlink)
register_fact_renderer("note", render_note)
register_fact_renderer("journal", render_journal)
register_context_provider(self_provider)
register_context_provider(notes_provider)
register_context_provider(journal_provider)
