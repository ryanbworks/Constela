"""Conversão de objetos ORM para os esquemas de resposta da API."""

from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import Conflict, Entity, Gift, Memory, MemoryEntity, Person, Relationship
from app.schemas.memories import ConflictOut, MemoryDetail, MemoryOut, MemoryRevisionOut
from app.schemas.people import (
    AttributeOut,
    BirthDate,
    GiftOut,
    PersonConnection,
    PersonDetail,
    PersonRef,
    PersonSummary,
    RelationshipOut,
)
from app.services.people import age_details, next_birthday

ATTRIBUTE_ORDER = {"interest": 0, "like": 1, "dislike": 2, "preference": 3, "trait": 4, "skill": 5, "care": 6, "other": 7}


def photo_url(entity: Entity) -> str | None:
    if isinstance(entity, Person) and entity.photo_file:
        # O nome do arquivo muda a cada upload, então serve também para invalidar o cache.
        return f"/api/people/{entity.id}/photo?v={entity.photo_file.split('.')[0][-8:]}"
    return None


def person_ref(entity: Entity) -> PersonRef:
    return PersonRef(id=entity.id, name=entity.name, photo_url=photo_url(entity))


def birth(person: Person) -> BirthDate | None:
    if not (person.birth_day or person.birth_month or person.birth_year):
        return None
    return BirthDate(day=person.birth_day, month=person.birth_month, year=person.birth_year)


def _counts(db: Session, ids: list[str]) -> tuple[dict[str, int], dict[str, int]]:
    if not ids:
        return {}, {}
    memories = dict(
        db.execute(
            select(MemoryEntity.entity_id, func.count())
            .where(MemoryEntity.entity_id.in_(ids))
            .group_by(MemoryEntity.entity_id)
        ).all()
    )
    rel_counts: dict[str, int] = {}
    for column in (Relationship.source_id, Relationship.target_id):
        for entity_id, count in db.execute(
            select(column, func.count()).where(column.in_(ids)).group_by(column)
        ).all():
            rel_counts[entity_id] = rel_counts.get(entity_id, 0) + count
    return memories, rel_counts


def people_summaries(db: Session, people: Iterable[Person]) -> list[PersonSummary]:
    people = list(people)
    memory_counts, rel_counts = _counts(db, [p.id for p in people])
    return [
        PersonSummary(
            id=p.id,
            name=p.name,
            nicknames=p.nicknames or [],
            categories=p.categories or [],
            occupation=p.occupation,
            photo_url=photo_url(p),
            is_favorite=p.is_favorite,
            birth=birth(p),
            next_birthday=next_birthday(p),
            memory_count=memory_counts.get(p.id, 0),
            relationship_count=rel_counts.get(p.id, 0),
            source=p.source,
            created_at=p.created_at,
            updated_at=p.updated_at,
        )
        for p in people
    ]


def gift_out(gift: Gift) -> GiftOut:
    return GiftOut.model_validate(gift)


def relationship_out(rel: Relationship) -> RelationshipOut:
    return RelationshipOut(
        id=rel.id,
        source=person_ref(rel.source_entity),
        target=person_ref(rel.target_entity),
        type=rel.type,
        label=rel.label,
        directed=rel.directed,
        status=rel.status,
        origin=rel.source,
        notes=rel.notes,
        created_at=rel.created_at,
    )


def person_connections(db: Session, person: Person) -> list[PersonConnection]:
    rels = db.scalars(
        select(Relationship)
        .where(or_(Relationship.source_id == person.id, Relationship.target_id == person.id))
        .order_by(Relationship.created_at)
    ).all()
    result = []
    for rel in rels:
        outgoing = rel.source_id == person.id
        other = rel.target_entity if outgoing else rel.source_entity
        direction = "mutual" if not rel.directed else ("outgoing" if outgoing else "incoming")
        result.append(
            PersonConnection(
                id=rel.id,
                person=person_ref(other),
                type=rel.type,
                label=rel.label,
                direction=direction,
                status=rel.status,
                notes=rel.notes,
            )
        )
    return result


def person_detail(db: Session, person: Person) -> PersonDetail:
    summary = people_summaries(db, [person])[0]
    current_age, birthday_age = age_details(person)
    attributes = sorted(person.attributes, key=lambda a: (ATTRIBUTE_ORDER.get(a.kind, 9), a.created_at))
    gifts = sorted(person.gifts, key=lambda g: (g.given_on or g.created_at.date()), reverse=True)
    open_conflicts = db.scalar(
        select(func.count()).select_from(Conflict).where(Conflict.entity_id == person.id, Conflict.status == "open")
    )
    from app.services.growth import contact_info  # import tardio: evita ciclo de importação

    return PersonDetail(
        **summary.model_dump(),
        **contact_info(db, person),
        current_age=current_age,
        next_birthday_age=birthday_age,
        description=person.description,
        notes=person.notes,
        attributes=[AttributeOut.model_validate(a) for a in attributes],
        relationships=person_connections(db, person),
        gifts=[gift_out(g) for g in gifts],
        open_conflicts=open_conflicts or 0,
    )


def memories_out(db: Session, memories: Iterable[Memory]) -> list[MemoryOut]:
    memories = list(memories)
    entity_ids = {link.entity_id for m in memories for link in m.links}
    entities = {e.id: e for e in db.scalars(select(Entity).where(Entity.id.in_(entity_ids)))} if entity_ids else {}
    result = []
    for m in memories:
        people = [person_ref(entities[link.entity_id]) for link in m.links if link.entity_id in entities]
        result.append(
            MemoryOut(
                id=m.id,
                content=m.content,
                kind=m.kind,
                structured=m.structured,
                occurred_on=m.occurred_on,
                occurred_text=m.occurred_text,
                source=m.source,
                status=m.status,
                important=m.important,
                people=sorted(people, key=lambda p: p.name.lower()),
                created_at=m.created_at,
                updated_at=m.updated_at,
            )
        )
    return result


def memory_detail(db: Session, memory: Memory) -> MemoryDetail:
    base = memories_out(db, [memory])[0]
    return MemoryDetail(
        **base.model_dump(),
        revisions=[MemoryRevisionOut.model_validate(r) for r in memory.revisions],
    )


def conflict_out(db: Session, conflict: Conflict) -> ConflictOut | None:
    entity = db.get(Entity, conflict.entity_id)
    if entity is None:
        return None
    return ConflictOut(
        id=conflict.id,
        entity=person_ref(entity),
        field=conflict.field,
        existing_value=conflict.existing_value,
        proposed_value=conflict.proposed_value,
        memory_id=conflict.memory_id,
        status=conflict.status,
        resolution=conflict.resolution,
        created_at=conflict.created_at,
    )
