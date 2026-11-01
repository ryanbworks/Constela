"""Relacionamentos entre pessoas (arestas do mapa mental)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_auth
from app.models import Entity, Relationship
from app.schemas.common import OkResponse
from app.schemas.people import RelationshipCreate, RelationshipOut, RelationshipUpdate
from app.services.serializers import relationship_out

router = APIRouter(prefix="/api/relationships", tags=["relacionamentos"], dependencies=[Depends(require_auth)])


def find_existing(db: Session, a: str, b: str, rel_type: str) -> Relationship | None:
    return db.scalar(
        select(Relationship).where(
            Relationship.type == rel_type,
            or_(
                and_(Relationship.source_id == a, Relationship.target_id == b),
                and_(Relationship.source_id == b, Relationship.target_id == a),
            ),
        )
    )


@router.get("", response_model=list[RelationshipOut])
def list_relationships(entity_id: str | None = None, db: Session = Depends(get_db)) -> list[RelationshipOut]:
    stmt = select(Relationship).order_by(Relationship.created_at)
    if entity_id:
        stmt = stmt.where(or_(Relationship.source_id == entity_id, Relationship.target_id == entity_id))
    return [relationship_out(r) for r in db.scalars(stmt)]


@router.post("", response_model=RelationshipOut, status_code=201)
def create_relationship(body: RelationshipCreate, db: Session = Depends(get_db)) -> RelationshipOut:
    if body.source_id == body.target_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Uma pessoa não pode se relacionar consigo mesma.")
    for entity_id in (body.source_id, body.target_id):
        if db.get(Entity, entity_id) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Pessoa não encontrada.")
    if find_existing(db, body.source_id, body.target_id, body.type):
        raise HTTPException(status.HTTP_409_CONFLICT, "Esse relacionamento já existe.")
    rel = Relationship(
        source_id=body.source_id,
        target_id=body.target_id,
        type=body.type,
        label=body.label or None,
        directed=body.directed,
        notes=body.notes or None,
        status=body.status,
        source="manual",
    )
    db.add(rel)
    db.commit()
    db.refresh(rel)
    return relationship_out(rel)


@router.patch("/{rel_id}", response_model=RelationshipOut)
def update_relationship(rel_id: str, body: RelationshipUpdate, db: Session = Depends(get_db)) -> RelationshipOut:
    rel = db.get(Relationship, rel_id)
    if rel is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Relacionamento não encontrado.")
    data = body.model_dump(exclude_unset=True)
    new_type = data.get("type")
    if new_type and new_type != rel.type:
        other = find_existing(db, rel.source_id, rel.target_id, new_type)
        if other and other.id != rel.id:
            raise HTTPException(status.HTTP_409_CONFLICT, "Já existe um relacionamento desse tipo entre essas pessoas.")
    for field, value in data.items():
        if field == "type" and value is None:
            continue
        setattr(rel, field, value if value != "" else None)
    db.commit()
    return relationship_out(rel)


@router.delete("/{rel_id}", response_model=OkResponse)
def delete_relationship(rel_id: str, db: Session = Depends(get_db)) -> OkResponse:
    rel = db.get(Relationship, rel_id)
    if rel is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Relacionamento não encontrado.")
    db.delete(rel)
    db.commit()
    return OkResponse()
