"""Estudos: matérias, timer de foco, sessões e resumo da semana."""

from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db, utcnow
from app.deps import require_auth
from app.models import Goal, StudySession, Subject
from app.schemas.brain import BacklinkOut, EntityRefOut
from app.schemas.common import OkResponse
from app.schemas.study import (
    SessionCreate,
    SessionOut,
    SessionUpdate,
    StudySummary,
    SubjectCreate,
    SubjectDetail,
    SubjectOut,
    SubjectUpdate,
    TimerOut,
    TimerStart,
    TimerStop,
)
from app.services import study
from app.services.growth import delete_entity_with_links, week_start
from app.services.links import backlinks, entity_ref, sync_links
from app.services.text import normalize

router = APIRouter(prefix="/api", tags=["estudos"], dependencies=[Depends(require_auth)])


def _get(db: Session, model, item_id: str | None, label: str):
    obj = db.get(model, item_id) if item_id else None
    if obj is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{label} não encontrada.")
    return obj


def _study_error(exc: study.StudyError) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc))


def refresh_subject(db: Session, subject: Subject) -> None:
    subject.search_text = normalize(f"{subject.name} {subject.description or ''}")
    db.flush()
    sync_links(db, "subject", subject.id, subject.description)


def session_out(db: Session, session: StudySession) -> SessionOut:
    subject = db.get(Subject, session.subject_id)
    return SessionOut(
        id=session.id, subject=EntityRefOut(**entity_ref(subject)), started_at=session.started_at,
        ended_at=session.ended_at, minutes=session.minutes, source=session.source, focus=session.focus,
        notes=session.notes, auto_closed=session.auto_closed, running=session.ended_at is None,
    )


def subject_out(db: Session, item: study.SubjectProgress) -> SubjectOut:
    s = item.subject
    goal = db.get(Goal, s.goal_id) if s.goal_id else None
    return SubjectOut(
        id=s.id, name=s.name, description=s.description, goal=EntityRefOut(**entity_ref(goal)) if goal else None,
        weekly_target_minutes=s.weekly_target_minutes, exam_date=s.exam_date, archived=s.archived,
        week_minutes=item.minutes, week_sessions=item.sessions, remaining_minutes=item.remaining,
        last_studied=item.last_studied, created_at=s.created_at,
    )


def _progress_of(db: Session, subject: Subject) -> study.SubjectProgress:
    return next(p for p in study.weekly_progress(db, include_archived=True) if p.subject.id == subject.id)


# ------------------------------------------------------------------ matérias
@router.get("/subjects", response_model=list[SubjectOut])
def list_subjects(archived: bool = False, db: Session = Depends(get_db)) -> list[SubjectOut]:
    return [subject_out(db, p) for p in study.weekly_progress(db, include_archived=archived) if archived or not p.subject.archived]


@router.post("/subjects", response_model=SubjectOut, status_code=201)
def create_subject(body: SubjectCreate, db: Session = Depends(get_db)) -> SubjectOut:
    if body.goal_id:
        _get(db, Goal, body.goal_id, "Meta")
    subject = Subject(**body.model_dump(), source="manual")
    db.add(subject)
    refresh_subject(db, subject)
    db.commit()
    return subject_out(db, _progress_of(db, subject))


@router.get("/subjects/{subject_id}", response_model=SubjectDetail)
def read_subject(subject_id: str, db: Session = Depends(get_db)) -> SubjectDetail:
    subject = _get(db, Subject, subject_id, "Matéria")
    sessions = db.scalars(
        select(StudySession).where(StudySession.subject_id == subject.id).order_by(StudySession.started_at.desc()).limit(60)
    ).all()
    total = db.scalar(select(func.coalesce(func.sum(StudySession.minutes), 0)).where(StudySession.subject_id == subject.id)) or 0
    return SubjectDetail(
        **subject_out(db, _progress_of(db, subject)).model_dump(),
        sessions=[session_out(db, s) for s in sessions],
        total_minutes=int(total),
        backlinks=[BacklinkOut(**b) for b in backlinks(db, subject)],
    )


@router.patch("/subjects/{subject_id}", response_model=SubjectOut)
def update_subject(subject_id: str, body: SubjectUpdate, db: Session = Depends(get_db)) -> SubjectOut:
    subject = _get(db, Subject, subject_id, "Matéria")
    data = body.model_dump(exclude_unset=True)
    if data.get("goal_id"):
        _get(db, Goal, data["goal_id"], "Meta")
    for field, value in data.items():
        if field in ("name", "description", "weekly_target_minutes", "archived") and value is None:
            continue
        setattr(subject, field, value)
    refresh_subject(db, subject)
    db.commit()
    return subject_out(db, _progress_of(db, subject))


@router.delete("/subjects/{subject_id}", response_model=OkResponse)
def delete_subject(subject_id: str, db: Session = Depends(get_db)) -> OkResponse:
    delete_entity_with_links(db, _get(db, Subject, subject_id, "Matéria"), "subject")
    db.commit()
    return OkResponse()


# --------------------------------------------------------------------- timer
@router.get("/study/timer", response_model=TimerOut)
def read_timer(db: Session = Depends(get_db)) -> TimerOut:
    closed = study.close_stale(db)
    active = study.active_session(db)
    db.commit()
    return TimerOut(active=session_out(db, active) if active else None, auto_closed=session_out(db, closed) if closed else None)


@router.post("/study/timer/start", response_model=TimerOut)
def start_timer(body: TimerStart, db: Session = Depends(get_db)) -> TimerOut:
    subject = _get(db, Subject, body.subject_id, "Matéria")
    closed = study.close_stale(db)
    session, previous = study.start_timer(db, subject)
    db.commit()
    return TimerOut(
        active=session_out(db, session),
        finished=session_out(db, previous) if previous else None,
        auto_closed=session_out(db, closed) if closed else None,
    )


@router.post("/study/timer/stop", response_model=TimerOut)
def stop_timer(body: TimerStop, db: Session = Depends(get_db)) -> TimerOut:
    try:
        session = study.stop_timer(db, focus=body.focus, notes=body.notes)
    except study.StudyError as exc:
        raise _study_error(exc) from exc
    db.commit()
    return TimerOut(active=None, finished=session_out(db, session) if session else None)


# ------------------------------------------------------------------- sessões
@router.get("/study/sessions", response_model=list[SessionOut])
def list_sessions(
    subject_id: str | None = None,
    start: date | None = None,
    end: date | None = None,
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[SessionOut]:
    stmt = select(StudySession).where(StudySession.ended_at.is_not(None)).order_by(StudySession.started_at.desc()).limit(limit)
    if subject_id:
        stmt = stmt.where(StudySession.subject_id == subject_id)
    if start or end:
        begin, finish = study.utc_bounds(start or date(1970, 1, 1), end or date.today())
        stmt = stmt.where(StudySession.started_at >= begin, StudySession.started_at < finish)
    return [session_out(db, s) for s in db.scalars(stmt)]


@router.post("/study/sessions", response_model=SessionOut, status_code=201)
def create_session(body: SessionCreate, db: Session = Depends(get_db)) -> SessionOut:
    subject = _get(db, Subject, body.subject_id, "Matéria")
    try:
        session = study.log_session(db, subject, body.minutes, body.day, notes=body.notes, focus=body.focus)
    except study.StudyError as exc:
        raise _study_error(exc) from exc
    db.commit()
    return session_out(db, session)


@router.patch("/study/sessions/{session_id}", response_model=SessionOut)
def update_session(session_id: str, body: SessionUpdate, db: Session = Depends(get_db)) -> SessionOut:
    session = _get(db, StudySession, session_id, "Sessão")
    if session.ended_at is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Pare o timer antes de editar a sessão.")
    data = body.model_dump(exclude_unset=True)
    if data.get("minutes") is not None:
        session.minutes = data["minutes"]
        session.ended_at = session.started_at + timedelta(minutes=data["minutes"])
        session.auto_closed = False  # o usuário conferiu
    if data.get("notes") is not None:
        session.notes = data["notes"]
    if "focus" in data:
        session.focus = data["focus"]
    db.commit()
    return session_out(db, session)


@router.delete("/study/sessions/{session_id}", response_model=OkResponse)
def delete_session(session_id: str, db: Session = Depends(get_db)) -> OkResponse:
    db.delete(_get(db, StudySession, session_id, "Sessão"))
    db.commit()
    return OkResponse()


# -------------------------------------------------------------------- resumo
@router.get("/study/summary", response_model=StudySummary)
def summary(day: date | None = None, db: Session = Depends(get_db)) -> StudySummary:
    """Semana (segunda a domingo) que contém ``day``; padrão: a semana atual."""
    day = day or date.today()
    start = week_start(day)
    end = start + timedelta(days=6)
    study.close_stale(db)
    db.commit()
    progress = study.weekly_progress(db, day)
    totals = study.minutes_between(db, start, end)
    begin, finish = study.utc_bounds(date.today(), date.today())
    today = db.scalars(
        select(StudySession).where(StudySession.started_at >= begin, StudySession.started_at < finish).order_by(StudySession.started_at.desc())
    ).all()
    active = study.active_session(db, utcnow())
    return StudySummary(
        week_start=start, week_end=end,
        total_minutes=sum(m for m, _ in totals.values()),
        target_minutes=sum(p.target for p in progress),
        streak=study.study_streak(db),
        days_studied=sorted(study.study_days(db, start, end)),
        subjects=[subject_out(db, p) for p in progress],
        today=[session_out(db, s) for s in today],
        active=session_out(db, active) if active else None,
    )
