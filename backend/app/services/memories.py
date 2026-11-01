"""Criação e edição de memórias, sempre registrando o histórico de alterações."""

from __future__ import annotations

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Entity, Extraction, Memory, MemoryEntity, MemoryRevision, Message
from app.services.text import normalize

EDITABLE_FIELDS = ("content", "kind", "occurred_on", "occurred_text", "important", "status", "structured")


def snapshot(memory: Memory) -> dict:
    return {
        "content": memory.content,
        "kind": memory.kind,
        "occurred_on": memory.occurred_on.isoformat() if memory.occurred_on else None,
        "occurred_text": memory.occurred_text,
        "important": memory.important,
        "status": memory.status,
        "structured": memory.structured,
        "entity_ids": sorted(link.entity_id for link in memory.links),
    }


def refresh_memory_search(db: Session, memory: Memory) -> None:
    names = []
    for link in memory.links:
        entity = db.get(Entity, link.entity_id)
        if entity:
            names.append(entity.name)
    memory.search_text = normalize(" ".join([memory.content, *names]))


def _set_links(memory: Memory, entity_ids: list[str], roles: dict[str, str] | None = None) -> None:
    roles = roles or {}
    wanted = list(dict.fromkeys(entity_ids))
    memory.links[:] = [link for link in memory.links if link.entity_id in wanted]
    current = {link.entity_id for link in memory.links}
    for entity_id in wanted:
        if entity_id not in current:
            memory.links.append(MemoryEntity(entity_id=entity_id, role=roles.get(entity_id, "mentioned")))


def create_memory(
    db: Session,
    *,
    content: str,
    entity_ids: list[str] | None = None,
    kind: str = "note",
    occurred_on: date | None = None,
    occurred_text: str | None = None,
    important: bool = False,
    source: str = "manual",
    status: str = "confirmed",
    structured: dict | None = None,
    changed_by: str = "user",
) -> Memory:
    memory = Memory(
        content=content.strip(),
        kind=kind,
        occurred_on=occurred_on,
        occurred_text=occurred_text,
        important=important,
        source=source,
        status=status,
        structured=structured,
    )
    db.add(memory)
    _set_links(memory, entity_ids or [])
    db.flush()
    refresh_memory_search(db, memory)
    memory.revisions.append(
        MemoryRevision(change_type="created", changed_by=changed_by, snapshot=snapshot(memory))
    )
    return memory


def update_memory(
    db: Session,
    memory: Memory,
    changes: dict,
    entity_ids: list[str] | None = None,
    changed_by: str = "user",
) -> Memory:
    before = snapshot(memory)
    for field, value in changes.items():
        if field in EDITABLE_FIELDS:
            setattr(memory, field, value.strip() if isinstance(value, str) and field == "content" else value)
    if entity_ids is not None:
        _set_links(memory, entity_ids)
    db.flush()
    refresh_memory_search(db, memory)
    after = snapshot(memory)
    if after != before:
        memory.revisions.append(
            MemoryRevision(change_type="updated", changed_by=changed_by, snapshot=after)
        )
    return memory


def link_entity(db: Session, memory: Memory, entity_id: str) -> None:
    if all(link.entity_id != entity_id for link in memory.links):
        memory.links.append(MemoryEntity(entity_id=entity_id))
        db.flush()
        refresh_memory_search(db, memory)


def delete_memory(db: Session, memory: Memory) -> None:
    """Exclusão definitiva: remove a memória, seu histórico, a extração que a originou
    e as cópias do texto guardadas no contexto das conversas com a IA."""
    for extraction in db.scalars(select(Extraction).where(Extraction.memory_id == memory.id)):
        db.delete(extraction)
    fact_id = f"memory:{memory.id}"
    for message in db.scalars(select(Message).where(Message.context.is_not(None))):
        context = message.context or []
        kept = [item for item in context if not (isinstance(item, dict) and item.get("ref") == fact_id)]
        if len(kept) != len(context):
            message.context = kept
    db.delete(memory)
