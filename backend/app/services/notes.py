"""Notas do segundo cérebro: criação, edição e exclusão, sempre sincronizando links."""

from __future__ import annotations

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.models import Link, Note
from app.services.links import clear_links, sync_links
from app.services.text import normalize

NOTE_FIELDS = ("name", "body", "kind", "tags", "pinned", "archived", "source_url")


def refresh_note_search(note: Note) -> None:
    note.search_text = normalize(" ".join([note.name, note.body or "", *(note.tags or [])]))


def create_note(db: Session, *, source: str = "manual", **fields) -> tuple[Note, list[str]]:
    note = Note(source=source, **{k: v for k, v in fields.items() if k in NOTE_FIELDS})
    refresh_note_search(note)
    db.add(note)
    db.flush()
    _, missing = sync_links(db, "note", note.id, note.body)
    return note, missing


def update_note(db: Session, note: Note, changes: dict) -> list[str]:
    for field, value in changes.items():
        if field in NOTE_FIELDS:
            setattr(note, field, value)
    refresh_note_search(note)
    db.flush()
    _, missing = sync_links(db, "note", note.id, note.body)
    return missing


def delete_note(db: Session, note: Note) -> None:
    """Exclusão definitiva: links que a nota fazia e que apontavam para ela somem junto."""
    clear_links(db, "note", note.id)
    db.execute(delete(Link).where(Link.target_id == note.id))
    db.delete(note)
