"""Informações contraditórias: registradas como conflito e resolvidas só pelo usuário."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import utcnow
from app.models import Attribute, Conflict, Person
from app.services.people import add_attribute, refresh_search_text

SCALAR_FIELDS = ("occupation", "description")


class ConflictError(ValueError):
    pass


def open_conflict(
    db: Session,
    person: Person,
    field: str,
    existing_value: dict | None,
    proposed_value: dict,
    memory_id: str | None,
) -> Conflict:
    """Cria um conflito, evitando duplicar um conflito aberto idêntico."""
    for conflict in db.scalars(
        select(Conflict).where(Conflict.entity_id == person.id, Conflict.status == "open", Conflict.field == field)
    ):
        if conflict.proposed_value == proposed_value:
            return conflict
    conflict = Conflict(
        entity_id=person.id,
        field=field,
        existing_value=existing_value,
        proposed_value=proposed_value,
        memory_id=memory_id,
    )
    db.add(conflict)
    return conflict


def resolve_conflict(db: Session, conflict: Conflict, resolution: str) -> None:
    if conflict.status != "open":
        raise ConflictError("Este conflito já foi resolvido.")
    person = db.get(Person, conflict.entity_id)
    if person is None:
        raise ConflictError("A pessoa deste conflito não existe mais.")
    proposed = conflict.proposed_value or {}

    if resolution != "keep_existing":
        if conflict.field in SCALAR_FIELDS:
            new_value = str(proposed.get("value") or "").strip()
            current = getattr(person, conflict.field)
            if resolution == "accept_new" or not current:
                setattr(person, conflict.field, new_value)
            else:
                separator = "\n\n" if conflict.field == "description" else " / "
                setattr(person, conflict.field, f"{current}{separator}{new_value}")
            refresh_search_text(person)
        elif conflict.field == "birth_date":
            if resolution == "keep_both":
                raise ConflictError("Uma pessoa só tem uma data de aniversário: escolha uma das opções.")
            person.birth_day = proposed.get("day")
            person.birth_month = proposed.get("month")
            person.birth_year = proposed.get("year")
        elif conflict.field == "attribute":
            existing_id = (conflict.existing_value or {}).get("attribute_id")
            if resolution == "accept_new" and existing_id:
                existing = db.get(Attribute, existing_id)
                if existing is not None:
                    db.delete(existing)
                    db.flush()
                    db.refresh(person)
            add_attribute(
                db,
                person,
                proposed.get("kind", "other"),
                str(proposed.get("value", "")),
                source=proposed.get("source", "ai_extraction"),
                status=proposed.get("status", "confirmed"),
                memory_id=conflict.memory_id,
            )
        else:
            raise ConflictError("Tipo de conflito desconhecido.")

    conflict.status = "resolved"
    conflict.resolution = resolution
    conflict.resolved_at = utcnow()
