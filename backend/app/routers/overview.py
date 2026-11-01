"""Painel inicial, busca global, mapa mental e conflitos."""

from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import Field
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_auth
from app.models import Conflict, Entity, Extraction, Memory, Person, Relationship
from app.schemas.common import OkResponse, Schema
from app.schemas.memories import BirthdayItem, ConflictOut, ConflictResolve, DashboardOut, SearchResult
from app.services.conflicts import ConflictError, resolve_conflict
from app.services.people import next_birthday
from app.services.serializers import conflict_out, memories_out, people_summaries, person_ref, photo_url
from app.services.text import normalize

router = APIRouter(prefix="/api", tags=["visão geral"], dependencies=[Depends(require_auth)])

BIRTHDAY_WINDOW_DAYS = 60


def _count(db: Session, model) -> int:
    return db.scalar(select(func.count()).select_from(model)) or 0


def upcoming_birthdays(db: Session, today: date, days: int = BIRTHDAY_WINDOW_DAYS) -> list[BirthdayItem]:
    items = []
    for person in db.scalars(select(Person).where(Person.birth_day.is_not(None))):
        nxt = next_birthday(person, today)
        if nxt is None or (nxt - today).days > days:
            continue
        items.append(
            BirthdayItem(
                person=person_ref(person),
                date=nxt,
                days_until=(nxt - today).days,
                turning=(nxt.year - person.birth_year) if person.birth_year else None,
            )
        )
    return sorted(items, key=lambda i: i.days_until)


@router.get("/dashboard", response_model=DashboardOut)
def dashboard(db: Session = Depends(get_db)) -> DashboardOut:
    today = date.today()
    # Ordenadas pela data exibida (a do acontecimento, ou a do registro quando não há).
    recent_memories = db.scalars(
        select(Memory)
        .order_by(func.coalesce(Memory.occurred_on, func.date(Memory.created_at)).desc(), Memory.created_at.desc())
        .limit(6)
    ).all()
    recent_people = db.scalars(select(Person).order_by(Person.created_at.desc()).limit(6)).all()
    # Acontecimentos relevantes: marcados como importantes ou eventos dos últimos 30 dias.
    highlights = db.scalars(
        select(Memory)
        .where(
            (Memory.important.is_(True))
            | ((Memory.kind == "event") & (Memory.occurred_on >= today - timedelta(days=30)))
        )
        .order_by(func.coalesce(Memory.occurred_on, func.date(Memory.created_at)).desc())
        .limit(5)
    ).all()
    return DashboardOut(
        people_count=_count(db, Person),
        memory_count=_count(db, Memory),
        relationship_count=_count(db, Relationship),
        recent_memories=memories_out(db, recent_memories),
        recent_people=people_summaries(db, recent_people),
        upcoming_birthdays=upcoming_birthdays(db, today),
        highlights=memories_out(db, highlights),
        open_conflicts=db.scalar(select(func.count()).select_from(Conflict).where(Conflict.status == "open")) or 0,
        pending_extractions=db.scalar(
            select(func.count()).select_from(Extraction).where(Extraction.status == "pending")
        )
        or 0,
        has_demo_data=(db.scalar(select(func.count()).select_from(Entity).where(Entity.source == "demo")) or 0) > 0,
    )


@router.get("/search", response_model=SearchResult)
def search(q: str = Query(..., min_length=1, max_length=200), db: Session = Depends(get_db)) -> SearchResult:
    term = normalize(q)
    if not term:
        return SearchResult(people=[], memories=[])
    people = db.scalars(
        select(Person).where(Person.search_text.contains(term)).order_by(func.lower(Person.name)).limit(8)
    ).all()
    stmt = select(Memory)
    for word in term.split():
        stmt = stmt.where(Memory.search_text.contains(word))
    memories = db.scalars(stmt.order_by(Memory.created_at.desc()).limit(8)).all()
    return SearchResult(people=people_summaries(db, people), memories=memories_out(db, memories))


# --------------------------------------------------------------------------- mapa
class GraphNode(Schema):
    id: str
    type: str
    name: str
    nicknames: list[str]
    categories: list[str]
    occupation: str | None
    photo_url: str | None
    is_favorite: bool
    x: float | None
    y: float | None


class GraphEdge(Schema):
    id: str
    source: str
    target: str
    type: str
    label: str | None
    directed: bool
    status: str


class GraphOut(Schema):
    nodes: list[GraphNode]
    edges: list[GraphEdge]


class NodePosition(Schema):
    """Posição fixada de uma estrela. ``x``/``y`` nulos soltam a estrela para a física do mapa."""

    id: str = Field(min_length=1, max_length=32)
    x: float | None = Field(ge=-1e6, le=1e6)
    y: float | None = Field(ge=-1e6, le=1e6)


class PositionsUpdate(Schema):
    positions: list[NodePosition] = Field(max_length=5000)


@router.get("/graph", response_model=GraphOut)
def graph(db: Session = Depends(get_db)) -> GraphOut:
    people = db.scalars(select(Person).order_by(Person.created_at)).all()
    edges = db.scalars(select(Relationship).order_by(Relationship.created_at)).all()
    node_ids = {p.id for p in people}
    return GraphOut(
        nodes=[
            GraphNode(
                id=p.id,
                type=p.type,
                name=p.name,
                nicknames=p.nicknames or [],
                categories=p.categories or [],
                occupation=p.occupation,
                photo_url=photo_url(p),
                is_favorite=p.is_favorite,
                x=p.graph_x,
                y=p.graph_y,
            )
            for p in people
        ],
        # Só arestas entre estrelas presentes no mapa (outros tipos de entidade têm telas próprias).
        edges=[
            GraphEdge(
                id=r.id,
                source=r.source_id,
                target=r.target_id,
                type=r.type,
                label=r.label,
                directed=r.directed,
                status=r.status,
            )
            for r in edges
            if r.source_id in node_ids and r.target_id in node_ids
        ],
    )


@router.put("/graph/positions", response_model=OkResponse)
def save_positions(body: PositionsUpdate, db: Session = Depends(get_db)) -> OkResponse:
    for pos in body.positions:
        if (pos.x is None) != (pos.y is None):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Informe x e y juntos (ou ambos nulos para soltar).")
        # Atualização direta: mover nós não deve alterar a data de edição da pessoa.
        db.execute(
            update(Entity)
            .where(Entity.id == pos.id)
            .values(graph_x=pos.x, graph_y=pos.y)
            .execution_options(synchronize_session=False)
        )
    db.commit()
    return OkResponse()


@router.delete("/graph/positions", response_model=OkResponse)
def reset_positions(db: Session = Depends(get_db)) -> OkResponse:
    db.execute(update(Entity).values(graph_x=None, graph_y=None).execution_options(synchronize_session=False))
    db.commit()
    return OkResponse()


# ---------------------------------------------------------------------- conflitos
@router.get("/conflicts", response_model=list[ConflictOut])
def list_conflicts(
    status_filter: str = Query("open", alias="status", pattern="^(open|resolved|all)$"),
    person_id: str | None = None,
    db: Session = Depends(get_db),
) -> list[ConflictOut]:
    stmt = select(Conflict).order_by(Conflict.created_at.desc())
    if status_filter != "all":
        stmt = stmt.where(Conflict.status == status_filter)
    if person_id:
        stmt = stmt.where(Conflict.entity_id == person_id)
    return [out for c in db.scalars(stmt) if (out := conflict_out(db, c)) is not None]


@router.post("/conflicts/{conflict_id}/resolve", response_model=ConflictOut)
def resolve(conflict_id: str, body: ConflictResolve, db: Session = Depends(get_db)) -> ConflictOut:
    conflict = db.get(Conflict, conflict_id)
    if conflict is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conflito não encontrado.")
    try:
        resolve_conflict(db, conflict, body.resolution)
    except ConflictError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    db.commit()
    out = conflict_out(db, conflict)
    assert out is not None
    return out
