"""Registro de decisões, revisões semanais/mensais, resurfacing e o painel "Hoje"."""

from __future__ import annotations

import asyncio
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_auth
from app.models import Decision, Habit, JournalEntry, Review, Task
from app.routers.growth import habit_out, task_out
from app.routers.overview import upcoming_birthdays
from app.schemas.brain import EntityRefOut
from app.schemas.common import OkResponse
from app.schemas.growth import ReconnectItem
from app.schemas.reflection import (
    DecisionCreate,
    DecisionOut,
    DecisionReviewIn,
    DecisionSummary,
    DecisionUpdate,
    OnThisDayItem,
    RediscoverItem,
    ResurfaceOut,
    ReviewCreate,
    ReviewOut,
    ReviewSummary,
    TodayOut,
)
from app.services import reflection
from app.services.growth import reconnect_list
from app.services.journal import curated_prompt
from app.services.links import entity_ref, link_targets, linked_entities
from app.services.resurfacing import on_this_day, rediscover
from app.services.serializers import person_ref
from app.services.text import normalize

router = APIRouter(prefix="/api", tags=["reflexão"], dependencies=[Depends(require_auth)])

_tasks: set[asyncio.Task] = set()


# ------------------------------------------------------------------ decisões
def _get_decision(db: Session, decision_id: str) -> Decision:
    decision = db.get(Decision, decision_id)
    if decision is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Decisão não encontrada.")
    return decision


def decision_summary(decision: Decision, today: date | None = None) -> DecisionSummary:
    today = today or date.today()
    return DecisionSummary(
        id=decision.id, title=decision.title, status=decision.status, decided_on=decision.decided_on,
        review_on=decision.review_on, due=reflection.is_due(decision, today),
        days_until_review=(decision.review_on - today).days if decision.review_on and decision.status == "open" else None,
        outcome_rating=decision.outcome_rating, created_at=decision.created_at, reviewed_at=decision.reviewed_at,
    )


def decision_out(db: Session, decision: Decision) -> DecisionOut:
    targets, missing = link_targets(db, reflection.decision_texts(decision))
    return DecisionOut(
        **decision_summary(decision).model_dump(),
        context=decision.context, options=decision.options, choice=decision.choice, reasoning=decision.reasoning,
        expected=decision.expected, outcome=decision.outcome, lesson=decision.lesson,
        links=[EntityRefOut(**entity_ref(e)) for e in linked_entities(db, "decision", decision.id)],
        link_targets={k: EntityRefOut(**v) for k, v in targets.items()},
        missing_links=missing,
        updated_at=decision.updated_at,
    )


def _check_dates(decided_on: date, review_on: date | None) -> None:
    if decided_on > date.today():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A data da decisão não pode estar no futuro.")
    if review_on is not None and review_on < decided_on:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A revisão precisa ser depois da data da decisão.")


@router.get("/decisions", response_model=list[DecisionSummary])
def list_decisions(
    status_filter: str | None = Query(None, alias="status", pattern="^(open|reviewed|due)$"),
    q: str | None = Query(None, max_length=200),
    db: Session = Depends(get_db),
) -> list[DecisionSummary]:
    today = date.today()
    stmt = select(Decision)
    if status_filter == "due":
        stmt = stmt.where(Decision.status == "open", Decision.review_on.is_not(None), Decision.review_on <= today)
    elif status_filter:
        stmt = stmt.where(Decision.status == status_filter)
    if q and (term := normalize(q)):
        for word in term.split():
            stmt = stmt.where(Decision.search_text.contains(word))
    # Vencidas primeiro, depois as abertas por data de revisão, depois as revisadas.
    due_first = case((Decision.status == "open", case((Decision.review_on <= today, 0), else_=1)), else_=2)
    nulls_last = case((Decision.review_on.is_(None), 1), else_=0)
    stmt = stmt.order_by(due_first, nulls_last, Decision.review_on, Decision.decided_on.desc(), Decision.created_at.desc())
    return [decision_summary(d, today) for d in db.scalars(stmt)]


@router.post("/decisions", response_model=DecisionOut, status_code=201)
def create_decision(body: DecisionCreate, db: Session = Depends(get_db)) -> DecisionOut:
    data = body.model_dump()
    data["decided_on"] = data["decided_on"] or date.today()
    _check_dates(data["decided_on"], data["review_on"])
    decision = Decision(**data)
    db.add(decision)
    reflection.refresh_decision(db, decision)
    db.commit()
    return decision_out(db, decision)


@router.get("/decisions/{decision_id}", response_model=DecisionOut)
def read_decision(decision_id: str, db: Session = Depends(get_db)) -> DecisionOut:
    return decision_out(db, _get_decision(db, decision_id))


@router.patch("/decisions/{decision_id}", response_model=DecisionOut)
def update_decision(decision_id: str, body: DecisionUpdate, db: Session = Depends(get_db)) -> DecisionOut:
    decision = _get_decision(db, decision_id)
    data = body.model_dump(exclude_unset=True)
    for field, value in data.items():
        if value is None and field not in ("review_on", "outcome_rating"):
            continue
        setattr(decision, field, value)
    _check_dates(decision.decided_on, decision.review_on)
    reflection.refresh_decision(db, decision)
    db.commit()
    db.refresh(decision)
    return decision_out(db, decision)


@router.post("/decisions/{decision_id}/review", response_model=DecisionOut)
def review_decision(decision_id: str, body: DecisionReviewIn, db: Session = Depends(get_db)) -> DecisionOut:
    """Registra como foi: melhor, como esperado ou pior, e o que aprendeu."""
    decision = _get_decision(db, decision_id)
    reflection.review_decision(decision, body.outcome, body.outcome_rating, body.lesson)
    reflection.refresh_decision(db, decision)
    db.commit()
    db.refresh(decision)
    return decision_out(db, decision)


@router.post("/decisions/{decision_id}/reopen", response_model=DecisionOut)
def reopen_decision(decision_id: str, db: Session = Depends(get_db)) -> DecisionOut:
    decision = _get_decision(db, decision_id)
    reflection.reopen_decision(decision)
    db.commit()
    db.refresh(decision)
    return decision_out(db, decision)


@router.delete("/decisions/{decision_id}", response_model=OkResponse)
def delete_decision(decision_id: str, db: Session = Depends(get_db)) -> OkResponse:
    reflection.delete_decision(db, _get_decision(db, decision_id))
    db.commit()
    return OkResponse()


# ------------------------------------------------------------------ revisões
def review_summary(review: Review) -> ReviewSummary:
    stats = review.stats or {}
    return ReviewSummary(
        id=review.id, period=review.period, start=review.start, end=review.end, status=review.status,
        journal_entries=stats.get("journal_entries", 0), mood_avg=stats.get("mood_avg"), habit_rate=stats.get("habit_rate"),
        created_at=review.created_at, updated_at=review.updated_at,
    )


def review_out(review: Review) -> ReviewOut:
    return ReviewOut(
        **review_summary(review).model_dump(),
        stats=review.stats or {}, content=review.content, facts=review.facts or [], error=review.error, model=review.model,
    )


def _get_review(db: Session, review_id: str) -> Review:
    review = db.get(Review, review_id)
    if review is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Revisão não encontrada.")
    return review


async def _generate(review_id: str, wait: bool) -> None:
    """Gera a reflexão agora (``wait``) ou em segundo plano, sem prender a requisição."""
    if wait:
        await reflection.generate_review(review_id)
    elif reflection.loop_running():
        reflection.request_generation()
    else:
        task = asyncio.create_task(reflection.generate_review(review_id))
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)
        await asyncio.sleep(0)


@router.get("/reviews", response_model=list[ReviewSummary])
def list_reviews(
    period: str | None = Query(None, pattern="^(week|month)$"),
    limit: int = Query(52, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[ReviewSummary]:
    stmt = select(Review)
    if period:
        stmt = stmt.where(Review.period == period)
    return [review_summary(r) for r in db.scalars(stmt.order_by(Review.start.desc(), Review.period).limit(limit))]


@router.get("/reviews/preview", response_model=ReviewOut)
def preview_review(period: str = Query("week", pattern="^(week|month)$"), db: Session = Depends(get_db)) -> ReviewOut:
    """Números do período atual até agora (nada é salvo e a IA não é chamada)."""
    today = date.today()
    start, end = reflection.period_bounds(period, today)
    stats = reflection.compute_stats(db, start, end, today)
    now = datetime.now().astimezone()
    return ReviewOut(
        id="", period=period, start=start, end=end, status="preview", journal_entries=stats["journal_entries"],
        mood_avg=stats["mood_avg"], habit_rate=stats["habit_rate"], created_at=now, updated_at=now,
        stats=stats, content="", facts=[], error=None, model=None,
    )


@router.post("/reviews", response_model=ReviewOut, status_code=201)
async def create_review(body: ReviewCreate, wait: bool = False, db: Session = Depends(get_db)) -> ReviewOut:
    """Cria (ou refaz) a revisão de um período. A reflexão da IA é gerada em segundo plano."""
    today = date.today()
    day = body.day or reflection.last_closed_period(body.period, datetime.now())[0]
    if day > today:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Esse período ainda não começou.")
    review = reflection.prepare_review(db, body.period, day, today)
    db.commit()
    await _generate(review.id, wait)
    db.refresh(review)
    return review_out(review)


@router.get("/reviews/{review_id}", response_model=ReviewOut)
def read_review(review_id: str, db: Session = Depends(get_db)) -> ReviewOut:
    return review_out(_get_review(db, review_id))


@router.post("/reviews/{review_id}/regenerate", response_model=ReviewOut)
async def regenerate_review(review_id: str, wait: bool = False, db: Session = Depends(get_db)) -> ReviewOut:
    """Recalcula os números (os registros podem ter mudado) e pede uma nova reflexão."""
    review = _get_review(db, review_id)
    review = reflection.prepare_review(db, review.period, review.start, date.today())
    db.commit()
    await _generate(review.id, wait)
    db.refresh(review)
    return review_out(review)


@router.delete("/reviews/{review_id}", response_model=OkResponse)
def delete_review(review_id: str, db: Session = Depends(get_db)) -> OkResponse:
    db.delete(_get_review(db, review_id))
    db.commit()
    return OkResponse()


# --------------------------------------------------------------- resurfacing
@router.get("/resurface", response_model=ResurfaceOut)
def resurface(day: date | None = None, db: Session = Depends(get_db)) -> ResurfaceOut:
    today = day or date.today()
    found = rediscover(db, today)
    return ResurfaceOut(
        on_this_day=[OnThisDayItem(**item) for item in on_this_day(db, today)],
        rediscover=RediscoverItem(**found) if found else None,
    )


# ---------------------------------------------------------------------- hoje
@router.get("/today", response_model=TodayOut)
def today_panel(db: Session = Depends(get_db)) -> TodayOut:
    """Tudo que pede atenção hoje, em uma chamada: diário, hábitos, prazos, decisões, pessoas e lembranças."""
    today = date.today()
    habits = [habit_out(db, h, today) for h in db.scalars(select(Habit).where(Habit.active.is_(True)).order_by(Habit.created_at))]
    tasks = db.scalars(
        select(Task).where(Task.done.is_(False), Task.due_on.is_not(None), Task.due_on <= today).order_by(Task.due_on, Task.created_at).limit(8)
    )
    latest = db.scalar(
        select(Review).where(Review.status.in_(("ready", "stats_only")), Review.end >= today - timedelta(days=8))
        .order_by(Review.end.desc(), Review.period).limit(1)
    )
    found = rediscover(db, today)
    return TodayOut(
        date=today,
        journal_written=db.scalar(select(func.count()).select_from(JournalEntry).where(JournalEntry.day == today)) > 0,
        prompt=curated_prompt(today),
        habits=habits,
        tasks_due=[task_out(db, t) for t in tasks],
        decisions_due=[decision_summary(d, today) for d in reflection.decisions_due(db, today, limit=5)],
        reconnect=[ReconnectItem(person=person_ref(p), **info) for p, info in reconnect_list(db, today, limit=3)],
        birthdays=upcoming_birthdays(db, today, days=7),
        on_this_day=[OnThisDayItem(**item) for item in on_this_day(db, today, limit=5)],
        rediscover=RediscoverItem(**found) if found else None,
        latest_review=review_summary(latest) if latest else None,
    )
