"""Fontes indexadas pela busca semântica: o texto que representa cada tipo de item.

Importar este módulo registra as fontes. Novos tipos (notas, diário...) registram
as suas aqui também, para que o indexador e a busca os conheçam.
"""

from __future__ import annotations

from collections.abc import Iterator

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import Attribute, Memory, MemoryEntity, Person
from app.services.ai_context import KIND_LABELS
from app.services.people import format_birth
from app.services.semantic import Described, register_source
from app.services.text import clip


# ------------------------------------------------------------------ memórias
def _memory_names(db: Session, memory: Memory) -> list[str]:
    names = []
    for link in memory.links:
        person = db.get(Person, link.entity_id)
        if person is not None:
            names.append(person.name)
    return names


def memory_text(db: Session, memory: Memory) -> str:
    names = _memory_names(db, memory)
    about = f"Sobre {', '.join(names)}. " if names else ""
    return f"{about}{memory.content}"


def _memory_texts(db: Session) -> Iterator[tuple[str, str]]:
    for memory in db.scalars(select(Memory).options(selectinload(Memory.links))):
        yield memory.id, memory_text(db, memory)


def _describe_memory(db: Session, memory: Memory) -> Described:
    names = _memory_names(db, memory)
    day = memory.occurred_on or memory.created_at.date()
    return Described(
        title=clip(memory.content, 90),
        snippet=", ".join(names) if names else "Memória",
        href=f"/memorias?abrir={memory.id}",
        date=day.isoformat(),
    )


# ------------------------------------------------------------------- pessoas
def person_text(person: Person) -> str:
    parts = [person.name]
    if person.nicknames:
        parts.append(f"Apelidos: {', '.join(person.nicknames)}.")
    if person.occupation:
        parts.append(f"Ocupação: {person.occupation}.")
    if person.categories:
        parts.append(f"Categorias: {', '.join(person.categories)}.")
    if birth := format_birth(person):
        parts.append(f"Aniversário: {birth}.")
    if person.description:
        parts.append(person.description)
    by_kind: dict[str, list[str]] = {}
    for attr in person.attributes:
        by_kind.setdefault(attr.kind, []).append(attr.value)
    for kind, values in by_kind.items():
        parts.append(f"{KIND_LABELS.get(kind, kind).capitalize()}: {', '.join(values)}.")
    if person.notes:
        parts.append(person.notes)
    return " ".join(parts)


def _person_texts(db: Session) -> Iterator[tuple[str, str]]:
    for person in db.scalars(select(Person).options(selectinload(Person.attributes))):
        yield person.id, person_text(person)


def _describe_person(_db: Session, person: Person) -> Described:
    detail = person.occupation or ", ".join(person.categories or []) or "Pessoa"
    return Described(title=person.name, snippet=detail, href=f"/pessoas/{person.id}")


register_source("memory", "Memória", Memory, _memory_texts, _describe_memory, watch=(MemoryEntity,))
register_source("person", "Pessoa", Person, _person_texts, _describe_person, watch=(Attribute,))
