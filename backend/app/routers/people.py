"""Pessoas: cadastro, perfil, foto, atributos, presentes e linha do tempo."""

from __future__ import annotations

from collections import Counter

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.deps import require_auth
from app.models import Attribute, Gift, Memory, MemoryEntity, Person, Relationship
from app.schemas.common import OkResponse
from app.schemas.memories import MemoryPage, TimelineItem
from app.schemas.people import (
    AttributeCreate,
    AttributeOut,
    AttributeUpdate,
    CategoryCount,
    DuplicateCandidate,
    GiftCreate,
    GiftOut,
    GiftUpdate,
    PersonCreate,
    PersonDetail,
    PersonSummary,
    PersonUpdate,
)
from app.services import photos
from app.services.memories import delete_memory
from app.services.people import add_attribute, find_by_name, refresh_search_text
from app.services.people import find_opposite_attribute
from app.services.conflicts import open_conflict
from app.services.serializers import gift_out, memories_out, people_summaries, person_detail, photo_url
from app.services.text import normalize

router = APIRouter(prefix="/api", tags=["pessoas"], dependencies=[Depends(require_auth)])


def get_person(db: Session, person_id: str) -> Person:
    person = db.get(Person, person_id)
    if person is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pessoa não encontrada.")
    return person


def _apply_birth(person: Person, birth) -> None:
    person.birth_day = birth.day if birth else None
    person.birth_month = birth.month if birth else None
    person.birth_year = birth.year if birth else None


# ----------------------------------------------------------------------- pessoas
@router.get("/people", response_model=list[PersonSummary])
def list_people(
    q: str | None = Query(None, max_length=200),
    category: str | None = Query(None, max_length=80),
    sort: str = Query("name", pattern="^(name|recent|updated)$"),
    favorites: bool = False,
    db: Session = Depends(get_db),
) -> list[PersonSummary]:
    stmt = select(Person)
    if q and (term := normalize(q)):
        stmt = stmt.where(Person.search_text.contains(term))
    if favorites:
        stmt = stmt.where(Person.is_favorite.is_(True))
    order = {
        "name": func.lower(Person.name),
        "recent": Person.created_at.desc(),
        "updated": Person.updated_at.desc(),
    }[sort]
    people = db.scalars(stmt.order_by(order)).all()
    if category:
        wanted = normalize(category)
        people = [p for p in people if any(normalize(c) == wanted for c in p.categories or [])]
    return people_summaries(db, people)


@router.get("/people/categories", response_model=list[CategoryCount])
def list_categories(db: Session = Depends(get_db)) -> list[CategoryCount]:
    counter: Counter[str] = Counter()
    display: dict[str, str] = {}
    for categories in db.scalars(select(Person.categories)):
        for category in categories or []:
            key = normalize(category)
            display.setdefault(key, category)
            counter[key] += 1
    return [CategoryCount(name=display[k], count=c) for k, c in sorted(counter.items(), key=lambda kv: display[kv[0]].lower())]


@router.get("/people/duplicates", response_model=list[DuplicateCandidate])
def check_duplicates(
    name: str = Query(..., min_length=1, max_length=200),
    exclude: str | None = None,
    db: Session = Depends(get_db),
) -> list[DuplicateCandidate]:
    """Pessoas com nome ou apelido parecido — mostradas antes de cadastrar alguém novo."""
    wanted = normalize(name)
    result = []
    for person in find_by_name(db, name):
        if person.id == exclude:
            continue
        exact = wanted in [normalize(n) for n in [person.name, *(person.nicknames or [])]]
        result.append(
            DuplicateCandidate(
                id=person.id,
                name=person.name,
                nicknames=person.nicknames or [],
                photo_url=photo_url(person),
                reason="Mesmo nome ou apelido" if exact else "Primeiro nome parecido",
            )
        )
    return result[:5]


@router.post("/people", response_model=PersonDetail, status_code=201)
def create_person(body: PersonCreate, db: Session = Depends(get_db)) -> PersonDetail:
    person = Person(
        name=body.name,
        nicknames=body.nicknames,
        categories=body.categories,
        description=body.description or None,
        occupation=body.occupation or None,
        notes=body.notes or None,
        is_favorite=body.is_favorite,
        source="manual",
    )
    _apply_birth(person, body.birth)
    refresh_search_text(person)
    db.add(person)
    db.flush()
    for attr in body.attributes:
        add_attribute(db, person, attr.kind, attr.value, status=attr.status)
    db.commit()
    return person_detail(db, person)


@router.get("/people/{person_id}", response_model=PersonDetail)
def read_person(person_id: str, db: Session = Depends(get_db)) -> PersonDetail:
    return person_detail(db, get_person(db, person_id))


@router.patch("/people/{person_id}", response_model=PersonDetail)
def update_person(person_id: str, body: PersonUpdate, db: Session = Depends(get_db)) -> PersonDetail:
    person = get_person(db, person_id)
    data = body.model_dump(exclude_unset=True)
    data.pop("attributes", None)
    if "birth" in data:
        _apply_birth(person, body.birth)
        data.pop("birth")
    for field, value in data.items():
        if field == "name" and value is None:
            continue
        setattr(person, field, value if value != "" else None)
    refresh_search_text(person)
    for attr in body.attributes or []:
        if opposite := find_opposite_attribute(person, attr.kind, attr.value):
            open_conflict(db, person, "attribute", {"attribute_id": opposite.id, "kind": opposite.kind, "value": opposite.value},
                          {"kind": attr.kind, "value": attr.value, "status": attr.status, "source": "manual"}, None)
        else:
            add_attribute(db, person, attr.kind, attr.value, status=attr.status)
    db.commit()
    return person_detail(db, person)


@router.delete("/people/{person_id}", response_model=OkResponse)
def delete_person(person_id: str, delete_memories: bool = False, db: Session = Depends(get_db)) -> OkResponse:
    """Exclui a pessoa. Com ``delete_memories``, apaga também as memórias só dela."""
    person = get_person(db, person_id)
    if delete_memories:
        memory_ids = db.scalars(select(MemoryEntity.memory_id).where(MemoryEntity.entity_id == person.id)).all()
        for memory_id in memory_ids:
            others = db.scalar(
                select(func.count())
                .select_from(MemoryEntity)
                .where(MemoryEntity.memory_id == memory_id, MemoryEntity.entity_id != person.id)
            )
            memory = db.get(Memory, memory_id)
            if memory and not others:
                delete_memory(db, memory)
    if person.photo_file:
        photos.delete_photo(person.photo_file)
    db.delete(person)
    db.commit()
    return OkResponse()


# -------------------------------------------------------------------------- foto
@router.post("/people/{person_id}/photo", response_model=PersonDetail)
async def upload_photo(person_id: str, file: UploadFile = File(...), db: Session = Depends(get_db)) -> PersonDetail:
    person = get_person(db, person_id)
    data = await file.read(get_settings().max_photo_bytes + 1)
    try:
        person.photo_file = photos.save_photo(person.id, data, person.photo_file)
    except photos.InvalidPhoto as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    db.commit()
    return person_detail(db, person)


@router.delete("/people/{person_id}/photo", response_model=PersonDetail)
def remove_photo(person_id: str, db: Session = Depends(get_db)) -> PersonDetail:
    person = get_person(db, person_id)
    if person.photo_file:
        photos.delete_photo(person.photo_file)
        person.photo_file = None
        db.commit()
    return person_detail(db, person)


@router.get("/people/{person_id}/photo")
def read_photo(person_id: str, db: Session = Depends(get_db)) -> FileResponse:
    person = get_person(db, person_id)
    path = photos.photo_path(person.photo_file) if person.photo_file else None
    if path is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sem foto.")
    ext = path.suffix.lstrip(".")
    return FileResponse(
        path,
        media_type=photos.MEDIA_TYPES.get(ext, "application/octet-stream"),
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )


# --------------------------------------------------------------------- atributos
@router.post("/people/{person_id}/attributes", response_model=AttributeOut, status_code=201)
def create_attribute(person_id: str, body: AttributeCreate, db: Session = Depends(get_db)) -> AttributeOut:
    person = get_person(db, person_id)
    attribute = add_attribute(db, person, body.kind, body.value, status=body.status)
    if attribute is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Essa informação já está registrada.")
    db.commit()
    return AttributeOut.model_validate(attribute)


@router.patch("/attributes/{attribute_id}", response_model=AttributeOut)
def update_attribute(attribute_id: str, body: AttributeUpdate, db: Session = Depends(get_db)) -> AttributeOut:
    attribute = db.get(Attribute, attribute_id)
    if attribute is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Informação não encontrada.")
    if body.value is not None:
        attribute.value = body.value
        attribute.normalized = normalize(body.value)
    if body.kind is not None:
        attribute.kind = body.kind
    if body.status is not None:
        attribute.status = body.status
    db.commit()
    return AttributeOut.model_validate(attribute)


@router.delete("/attributes/{attribute_id}", response_model=OkResponse)
def delete_attribute(attribute_id: str, db: Session = Depends(get_db)) -> OkResponse:
    attribute = db.get(Attribute, attribute_id)
    if attribute is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Informação não encontrada.")
    db.delete(attribute)
    db.commit()
    return OkResponse()


# ---------------------------------------------------------------------- presentes
@router.post("/people/{person_id}/gifts", response_model=GiftOut, status_code=201)
def create_gift(person_id: str, body: GiftCreate, db: Session = Depends(get_db)) -> GiftOut:
    person = get_person(db, person_id)
    gift = Gift(person_id=person.id, **body.model_dump())
    db.add(gift)
    db.commit()
    return gift_out(gift)


@router.patch("/gifts/{gift_id}", response_model=GiftOut)
def update_gift(gift_id: str, body: GiftUpdate, db: Session = Depends(get_db)) -> GiftOut:
    gift = db.get(Gift, gift_id)
    if gift is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Presente não encontrado.")
    for field, value in body.model_dump(exclude_unset=True).items():
        if field == "description" and value is None:
            continue
        setattr(gift, field, value)
    db.commit()
    return gift_out(gift)


@router.delete("/gifts/{gift_id}", response_model=OkResponse)
def delete_gift(gift_id: str, db: Session = Depends(get_db)) -> OkResponse:
    gift = db.get(Gift, gift_id)
    if gift is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Presente não encontrado.")
    db.delete(gift)
    db.commit()
    return OkResponse()


# ----------------------------------------------------------- memórias e histórico
@router.get("/people/{person_id}/memories", response_model=MemoryPage)
def person_memories(
    person_id: str,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
) -> MemoryPage:
    person = get_person(db, person_id)
    base = select(Memory).join(MemoryEntity).where(MemoryEntity.entity_id == person.id)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    memories = db.scalars(
        base.order_by(func.coalesce(Memory.occurred_on, func.date(Memory.created_at)).desc(), Memory.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return MemoryPage(items=memories_out(db, memories), total=total)


@router.get("/people/{person_id}/timeline", response_model=list[TimelineItem])
def person_timeline(person_id: str, db: Session = Depends(get_db)) -> list[TimelineItem]:
    """Linha do tempo: memórias, presentes e relacionamentos em ordem cronológica (mais recente primeiro)."""
    person = get_person(db, person_id)
    items: list[TimelineItem] = []

    memories = db.scalars(select(Memory).join(MemoryEntity).where(MemoryEntity.entity_id == person.id)).all()
    for memory, out in zip(memories, memories_out(db, memories)):
        items.append(
            TimelineItem(
                type="memory",
                id=memory.id,
                date=memory.occurred_on or memory.created_at.date(),
                date_is_record=memory.occurred_on is None,
                title={"event": "Acontecimento", "fact": "Fato"}.get(memory.kind, "Memória"),
                detail=memory.content,
                memory=out,
            )
        )
    for gift in person.gifts:
        verb = "Presente dado" if gift.direction == "given" else "Presente recebido"
        items.append(
            TimelineItem(
                type="gift",
                id=gift.id,
                date=gift.given_on or gift.created_at.date(),
                date_is_record=gift.given_on is None,
                title=f"{verb}: {gift.description}",
                detail=gift.occasion,
            )
        )
    rels = db.scalars(
        select(Relationship).where(or_(Relationship.source_id == person.id, Relationship.target_id == person.id))
    ).all()
    for rel in rels:
        other = rel.target_entity if rel.source_id == person.id else rel.source_entity
        items.append(
            TimelineItem(
                type="relationship",
                id=rel.id,
                date=rel.created_at.date(),
                date_is_record=True,
                title=f"Conexão registrada com {other.name}",
                detail=rel.label,
            )
        )
    items.append(
        TimelineItem(
            type="person_created",
            id=person.id,
            date=person.created_at.date(),
            date_is_record=True,
            title="Pessoa cadastrada",
        )
    )
    items.sort(key=lambda i: (i.date, i.type != "person_created"), reverse=True)
    return items
