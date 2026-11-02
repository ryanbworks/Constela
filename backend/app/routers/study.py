"""Estudos: matérias, timer de foco, sessões e resumo da semana."""

from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db, utcnow
from app.deps import require_auth
from app.models import Flashcard, Goal, Note, StudyBlock, StudySession, Subject
from app.schemas.brain import BacklinkOut, EntityRefOut
from app.schemas.common import OkResponse
from app.schemas.study import (
    BlockBatchIn,
    BlockOut,
    BlockUpdate,
    PlannedBlock,
    PlanOut,
    PlanSettings,
    CardBatchIn,
    CardCheckIn,
    CardCheckOut,
    CardCreate,
    CardGenerateIn,
    CardGenerateOut,
    CardOut,
    CardReviewIn,
    CardUpdate,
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
from app.services import google_calendar, study, study_plan
from app.services.ai_settings import get_ai_settings
from app.services.flashcard_generation import check_answer, generate_cards
from app.services.ollama import AIError
from app.services.srs import preview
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


def subject_out(db: Session, item: study.SubjectProgress, counts: dict[str, tuple[int, int]] | None = None) -> SubjectOut:
    s = item.subject
    goal = db.get(Goal, s.goal_id) if s.goal_id else None
    total, due = (counts if counts is not None else study.card_counts(db)).get(s.id, (0, 0))
    return SubjectOut(
        cards_total=total, cards_due=due,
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
    counts = study.card_counts(db)
    return [subject_out(db, p, counts) for p in study.weekly_progress(db, include_archived=archived) if archived or not p.subject.archived]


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
    counts = study.card_counts(db)
    return StudySummary(
        cards_due=db.scalar(select(func.count()).select_from(study.due_cards_stmt().subquery())) or 0,
        week_start=start, week_end=end,
        total_minutes=sum(m for m, _ in totals.values()),
        target_minutes=sum(p.target for p in progress),
        streak=study.study_streak(db),
        days_studied=sorted(study.study_days(db, start, end)),
        subjects=[subject_out(db, p, counts) for p in progress],
        today=[session_out(db, s) for s in today],
        active=session_out(db, active) if active else None,
    )


# ---------------------------------------------------------------- flashcards
def _ai_error(exc: AIError) -> HTTPException:
    return HTTPException(exc.status_code, {"code": exc.code, "message": str(exc)})


def card_out(db: Session, card: Flashcard, today: date | None = None) -> CardOut:
    subject = db.get(Subject, card.subject_id)
    return CardOut(
        id=card.id, subject=EntityRefOut(**entity_ref(subject)), front=card.front, back=card.back,
        source_type=card.source_type, source_id=card.source_id, source_quote=card.source_quote,
        suspended=card.suspended, due=card.due, interval_days=card.interval_days, reps=card.reps,
        lapses=card.lapses, last_reviewed_at=card.last_reviewed_at, created_at=card.created_at,
        next_intervals=preview(study.card_state(card), today or date.today()),
    )


@router.get("/flashcards", response_model=list[CardOut])
def list_cards(
    subject_id: str | None = None,
    due: bool = False,
    limit: int = Query(200, ge=1, le=1000),
    db: Session = Depends(get_db),
) -> list[CardOut]:
    """Com ``due=true``, a fila de revisão de hoje (mais atrasados primeiro)."""
    if due:
        stmt = study.due_cards_stmt(subject_id=subject_id)
    else:
        stmt = select(Flashcard).order_by(Flashcard.created_at.desc())
        if subject_id:
            stmt = stmt.where(Flashcard.subject_id == subject_id)
    return [card_out(db, c) for c in db.scalars(stmt.limit(limit))]


@router.post("/flashcards", response_model=CardOut, status_code=201)
def create_card(body: CardCreate, db: Session = Depends(get_db)) -> CardOut:
    subject = _get(db, Subject, body.subject_id, "Matéria")
    card = study.new_card(subject, body.front, body.back)
    db.add(card)
    db.commit()
    return card_out(db, card)


@router.post("/flashcards/batch", response_model=list[CardOut], status_code=201)
def create_cards(body: CardBatchIn, db: Session = Depends(get_db)) -> list[CardOut]:
    """Salva os cards revisados da prévia gerada pela IA."""
    subject = _get(db, Subject, body.subject_id, "Matéria")
    if body.source_type == "note":
        _get(db, Note, body.source_id, "Nota")
    cards = [
        study.new_card(subject, c.front.strip()[:2000], c.back.strip()[:2000], source_type=body.source_type,
                       source_id=body.source_id, source_quote=c.quote.strip()[:400])
        for c in body.cards if c.front.strip() and c.back.strip()
    ]
    if not cards:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Nenhum card com frente e verso preenchidos.")
    db.add_all(cards)
    db.commit()
    return [card_out(db, c) for c in cards]


@router.patch("/flashcards/{card_id}", response_model=CardOut)
def update_card(card_id: str, body: CardUpdate, db: Session = Depends(get_db)) -> CardOut:
    card = _get(db, Flashcard, card_id, "Card")
    data = body.model_dump(exclude_unset=True)
    if data.get("subject_id"):
        _get(db, Subject, data["subject_id"], "Matéria")
    for field, value in data.items():
        if value is not None:
            setattr(card, field, value)
    db.commit()
    return card_out(db, card)


@router.delete("/flashcards/{card_id}", response_model=OkResponse)
def delete_card(card_id: str, db: Session = Depends(get_db)) -> OkResponse:
    db.delete(_get(db, Flashcard, card_id, "Card"))
    db.commit()
    return OkResponse()


@router.post("/flashcards/{card_id}/review", response_model=CardOut)
def review_card(card_id: str, body: CardReviewIn, db: Session = Depends(get_db)) -> CardOut:
    card = study.review_card(db, _get(db, Flashcard, card_id, "Card"), body.grade)
    db.commit()
    return card_out(db, card)


@router.post("/flashcards/{card_id}/check", response_model=CardCheckOut)
async def check_card(card_id: str, body: CardCheckIn, db: Session = Depends(get_db)) -> CardCheckOut:
    """A IA compara a resposta digitada com o verso e sugere a nota. Nada é gravado."""
    card = _get(db, Flashcard, card_id, "Card")
    front, back = card.front, card.back
    db.rollback()  # nenhuma transação aberta enquanto a IA pensa
    try:
        result = await check_answer(get_ai_settings(db), front, back, body.answer)
    except AIError as exc:
        raise _ai_error(exc) from exc
    return CardCheckOut(**result)


@router.post("/flashcards/generate", response_model=CardGenerateOut)
async def generate(body: CardGenerateIn, db: Session = Depends(get_db)) -> CardGenerateOut:
    """Prévia de cards tirados de uma nota ou de um texto. Nada é salvo aqui."""
    if body.note_id:
        note = _get(db, Note, body.note_id, "Nota")
        text = f"{note.name}\n\n{note.body or ''}"
    else:
        text = body.text
    if not text.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Cole um texto ou escolha uma nota com conteúdo.")
    settings = get_ai_settings(db)
    db.rollback()
    try:
        result = await generate_cards(settings, text, body.max_cards)
    except AIError as exc:
        raise _ai_error(exc) from exc
    return CardGenerateOut(cards=result.cards, dropped=result.dropped, ai=result.ai)


# ------------------------------------------------------------- blocos e plano
def block_out(db: Session, block: StudyBlock) -> BlockOut:
    subject = db.get(Subject, block.subject_id)
    return BlockOut(
        id=block.id, subject=EntityRefOut(**entity_ref(subject)), starts_at=block.starts_at, ends_at=block.ends_at,
        minutes=round((block.ends_at - block.starts_at).total_seconds() / 60), status=block.status,
        on_google=bool(block.google_event_id),
    )


def _plan_summary(blocks: list) -> str:
    if not blocks:
        return "Nada a planejar: as metas da semana já estão cobertas (ou não há metas semanais)."
    per: dict[str, list[int]] = {}
    for b in blocks:
        per.setdefault(b.subject, []).append(b.minutes)
    total = sum(b.minutes for b in blocks)
    parts = ", ".join(f"{name} {len(m)}× ({sum(m)} min)" for name, m in per.items())
    return f"{len(blocks)} bloco(s), {total} min no total: {parts}."


@router.get("/study/blocks", response_model=list[BlockOut])
def list_blocks(day: date | None = None, db: Session = Depends(get_db)) -> list[BlockOut]:
    """Blocos da semana (segunda a domingo) que contém ``day``."""
    start = week_start(day or date.today())
    begin, finish = study.utc_bounds(start, start + timedelta(days=6))
    stmt = select(StudyBlock).where(StudyBlock.starts_at >= begin, StudyBlock.starts_at < finish).order_by(StudyBlock.starts_at)
    return [block_out(db, b) for b in db.scalars(stmt)]


@router.post("/study/plan/preview", response_model=PlanOut)
def plan_preview(db: Session = Depends(get_db)) -> PlanOut:
    """Proposta de blocos para o resto da semana. Nada é salvo."""
    google = google_calendar.load(db)
    events = google_calendar.cached_events(db) if google_calendar.is_connected(google) else {"fetched_at": None, "events": []}
    busy = google_calendar.busy_intervals(db) if events["fetched_at"] else []
    blocks = study_plan.plan_week(db, busy)
    return PlanOut(
        blocks=[PlannedBlock(subject_id=b.subject_id, subject=b.subject, starts_at=b.starts_at, ends_at=b.ends_at, minutes=b.minutes) for b in blocks],
        calendar_considered=bool(events["fetched_at"]),
        calendar_fetched_at=events["fetched_at"],
        windows=study_plan.load_windows(db),
        summary=_plan_summary(blocks),
    )


@router.get("/study/plan/settings", response_model=PlanSettings)
def read_plan_settings(db: Session = Depends(get_db)) -> PlanSettings:
    return PlanSettings(windows=study_plan.load_windows(db))


@router.put("/study/plan/settings", response_model=PlanSettings)
def update_plan_settings(body: PlanSettings, db: Session = Depends(get_db)) -> PlanSettings:
    windows = {day: [[a, b] for a, b in spans if a < b] for day, spans in body.windows.items()}
    study_plan.save_windows(db, windows)
    db.commit()
    return PlanSettings(windows=study_plan.load_windows(db))


@router.post("/study/blocks", response_model=list[BlockOut], status_code=201)
def create_blocks(body: BlockBatchIn, db: Session = Depends(get_db)) -> list[BlockOut]:
    """Confirma a proposta (ou blocos avulsos). Com o Google conectado, viram eventos."""
    blocks = []
    for item in body.blocks:
        _get(db, Subject, item.subject_id, "Matéria")
        if item.ends_at <= item.starts_at or item.ends_at - item.starts_at > timedelta(hours=6):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Cada bloco precisa terminar depois de começar e durar até 6 horas.")
        blocks.append(StudyBlock(subject_id=item.subject_id, starts_at=item.starts_at, ends_at=item.ends_at))
    db.add_all(blocks)
    db.commit()
    google_calendar.request_sync()
    return [block_out(db, b) for b in blocks]


@router.patch("/study/blocks/{block_id}", response_model=BlockOut)
def update_block(block_id: str, body: BlockUpdate, db: Session = Depends(get_db)) -> BlockOut:
    block = _get(db, StudyBlock, block_id, "Bloco")
    data = body.model_dump(exclude_unset=True)
    starts, ends = data.get("starts_at") or block.starts_at, data.get("ends_at") or block.ends_at
    if ends <= starts:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "O bloco precisa terminar depois de começar.")
    block.starts_at, block.ends_at = starts, ends
    if data.get("status"):
        block.status = data["status"]
        if block.status == "skipped" and block.google_event_id:
            # Pulado: sai da agenda do Google, fica aqui no histórico.
            google_calendar.queue_delete(db, block.google_event_id)
            block.google_event_id = block.google_etag = None
    db.commit()
    google_calendar.request_sync()
    return block_out(db, block)


@router.delete("/study/blocks/{block_id}", response_model=OkResponse)
def delete_block(block_id: str, db: Session = Depends(get_db)) -> OkResponse:
    block = _get(db, StudyBlock, block_id, "Bloco")
    if block.google_event_id:
        google_calendar.queue_delete(db, block.google_event_id)
    db.delete(block)
    db.commit()
    google_calendar.request_sync()
    return OkResponse()
