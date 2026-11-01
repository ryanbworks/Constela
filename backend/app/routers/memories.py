"""Memórias: registro, edição com histórico e exclusão definitiva."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_auth
from app.models import Entity, Memory, MemoryEntity
from app.schemas.common import OkResponse
from app.schemas.memories import MemoryCreate, MemoryDetail, MemoryOut, MemoryPage, MemoryUpdate
from app.services.dates import resolve_date
from app.services.memories import create_memory, delete_memory, update_memory
from app.services.serializers import memories_out, memory_detail
from app.services.text import normalize

router = APIRouter(prefix="/api/memories", tags=["memórias"], dependencies=[Depends(require_auth)])


def _check_people(db: Session, ids: list[str]) -> list[str]:
    ids = list(dict.fromkeys(ids))
    if ids:
        found = set(db.scalars(select(Entity.id).where(Entity.id.in_(ids))))
        if missing := [i for i in ids if i not in found]:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"Pessoa não encontrada: {missing[0]}")
    return ids


def get_memory(db: Session, memory_id: str) -> Memory:
    memory = db.get(Memory, memory_id)
    if memory is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Memória não encontrada.")
    return memory


@router.get("", response_model=MemoryPage)
def list_memories(
    q: str | None = Query(None, max_length=200),
    person_id: str | None = None,
    kind: str | None = Query(None, pattern="^(note|event|fact)$"),
    status_filter: str | None = Query(None, alias="status", pattern="^(confirmed|interpretation|suggestion)$"),
    important: bool | None = None,
    limit: int = Query(30, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
) -> MemoryPage:
    stmt = select(Memory)
    if q and (term := normalize(q)):
        for word in term.split():
            stmt = stmt.where(Memory.search_text.contains(word))
    if person_id:
        stmt = stmt.where(Memory.id.in_(select(MemoryEntity.memory_id).where(MemoryEntity.entity_id == person_id)))
    if kind:
        stmt = stmt.where(Memory.kind == kind)
    if status_filter:
        stmt = stmt.where(Memory.status == status_filter)
    if important is not None:
        stmt = stmt.where(Memory.important.is_(important))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    # Ordem pela data exibida na lista: a do acontecimento ou, sem ela, a do registro.
    memories = db.scalars(
        stmt.order_by(func.coalesce(Memory.occurred_on, func.date(Memory.created_at)).desc(), Memory.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return MemoryPage(items=memories_out(db, memories), total=total)


@router.post("", response_model=MemoryOut, status_code=201)
def add_memory(body: MemoryCreate, db: Session = Depends(get_db)) -> MemoryOut:
    occurred_on = body.occurred_on or resolve_date(body.occurred_text)
    memory = create_memory(
        db,
        content=body.content,
        entity_ids=_check_people(db, body.person_ids),
        kind=body.kind,
        occurred_on=occurred_on,
        occurred_text=body.occurred_text or None,
        important=body.important,
        status=body.status,
    )
    db.commit()
    return memories_out(db, [memory])[0]


@router.get("/{memory_id}", response_model=MemoryDetail)
def read_memory(memory_id: str, db: Session = Depends(get_db)) -> MemoryDetail:
    return memory_detail(db, get_memory(db, memory_id))


@router.patch("/{memory_id}", response_model=MemoryDetail)
def edit_memory(memory_id: str, body: MemoryUpdate, db: Session = Depends(get_db)) -> MemoryDetail:
    memory = get_memory(db, memory_id)
    changes = body.model_dump(exclude_unset=True)
    person_ids = changes.pop("person_ids", None)
    if changes.get("content", "") is None:
        changes.pop("content")
    if "occurred_text" in changes and "occurred_on" not in changes and changes["occurred_text"]:
        changes["occurred_on"] = resolve_date(changes["occurred_text"])
    update_memory(db, memory, changes, _check_people(db, person_ids) if person_ids is not None else None)
    db.commit()
    db.refresh(memory)
    return memory_detail(db, memory)


@router.post("/{memory_id}/confirm", response_model=MemoryDetail)
def confirm_memory(memory_id: str, db: Session = Depends(get_db)) -> MemoryDetail:
    """Marca uma interpretação da IA como fato confirmado pelo usuário."""
    memory = get_memory(db, memory_id)
    update_memory(db, memory, {"status": "confirmed"})
    db.commit()
    db.refresh(memory)
    return memory_detail(db, memory)


@router.delete("/{memory_id}", response_model=OkResponse)
def remove_memory(memory_id: str, db: Session = Depends(get_db)) -> OkResponse:
    delete_memory(db, get_memory(db, memory_id))
    db.commit()
    return OkResponse()
