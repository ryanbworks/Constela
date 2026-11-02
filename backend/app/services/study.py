"""Regras de estudo: timer, registro de sessões, progresso da semana e sequência de dias.

O timer vive no servidor (uma sessão com ``ended_at`` vazio): sobrevive a recarregar a página
e aparece em todos os dispositivos. Só existe um por vez; iniciar outro encerra o anterior.
Dias e semanas são locais (a semana começa na segunda), os horários ficam em UTC.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import utcnow
from app.models import StudySession, Subject
from app.services.growth import week_start
from app.services.text import normalize

# Timer esquecido aberto: o servidor encerra e marca para conferir.
MAX_OPEN = timedelta(hours=4)
MAX_SESSION_MINUTES = 12 * 60


class StudyError(ValueError):
    """Pedido de estudo inválido (mensagem pronta para o usuário)."""


def local_day(moment: datetime) -> date:
    return moment.astimezone().date()


def utc_bounds(start: date, end: date) -> tuple[datetime, datetime]:
    """Limites em UTC dos dias locais ``start`` a ``end`` (inclusive)."""
    begin = datetime.combine(start, time.min).astimezone(timezone.utc)
    finish = datetime.combine(end + timedelta(days=1), time.min).astimezone(timezone.utc)
    return begin, finish


# -------------------------------------------------------------------- timer
def close_stale(db: Session, now: datetime | None = None) -> StudySession | None:
    """Encerra um timer aberto há mais de 4 h. Devolve a sessão encerrada, se houver."""
    now = now or utcnow()
    session = db.scalar(select(StudySession).where(StudySession.ended_at.is_(None)))
    if session is None or now - session.started_at <= MAX_OPEN:
        return None
    session.ended_at = session.started_at + MAX_OPEN
    session.minutes = int(MAX_OPEN.total_seconds() // 60)
    session.auto_closed = True
    db.flush()
    return session


def active_session(db: Session, now: datetime | None = None) -> StudySession | None:
    close_stale(db, now)
    return db.scalar(select(StudySession).where(StudySession.ended_at.is_(None)))


def _finish(session: StudySession, now: datetime) -> None:
    session.ended_at = now
    session.minutes = max(0, round((now - session.started_at).total_seconds() / 60))


def start_timer(db: Session, subject: Subject, now: datetime | None = None) -> tuple[StudySession, StudySession | None]:
    """Começa o timer da matéria. Se outro estiver rodando, ele é encerrado e devolvido."""
    now = now or utcnow()
    previous = active_session(db, now)
    if previous is not None:
        if previous.subject_id == subject.id:
            return previous, None
        _finish(previous, now)
        if previous.minutes < 1:
            db.delete(previous)
            previous = None
    session = StudySession(subject_id=subject.id, started_at=now, source="timer")
    db.add(session)
    db.flush()
    return session, previous


def stop_timer(db: Session, now: datetime | None = None, focus: int | None = None, notes: str = "") -> StudySession | None:
    """Encerra o timer. Menos de 1 minuto não vira sessão (devolve ``None``)."""
    now = now or utcnow()
    session = active_session(db, now)
    if session is None:
        raise StudyError("Nenhum timer está rodando.")
    _finish(session, now)
    if session.minutes < 1:
        db.delete(session)
        db.flush()
        return None
    session.focus = focus
    if notes:
        session.notes = notes
    db.flush()
    return session


def log_session(db: Session, subject: Subject, minutes: int, day: date | None = None, *, notes: str = "",
                focus: int | None = None, source: str = "manual", now: datetime | None = None) -> StudySession:
    """Registra tempo já estudado. Hoje termina agora; outro dia fica ao meio-dia local."""
    now = now or utcnow()
    today = local_day(now)
    day = day or today
    if minutes < 1 or minutes > MAX_SESSION_MINUTES:
        raise StudyError("Informe entre 1 minuto e 12 horas de estudo.")
    if day > today:
        raise StudyError("Não dá para registrar estudo num dia que ainda não chegou.")
    if day == today:
        started = now - timedelta(minutes=minutes)
        ended = now
    else:
        started = datetime.combine(day, time(12)).astimezone(timezone.utc)
        ended = started + timedelta(minutes=minutes)
    session = StudySession(subject_id=subject.id, started_at=started, ended_at=ended, minutes=minutes,
                           source=source, notes=notes, focus=focus)
    db.add(session)
    db.flush()
    return session


# ------------------------------------------------------------ progresso
@dataclass
class SubjectProgress:
    subject: Subject
    minutes: int
    sessions: int
    target: int
    last_studied: date | None

    @property
    def remaining(self) -> int:
        return max(self.target - self.minutes, 0)


def _closed(stmt):
    return stmt.where(StudySession.ended_at.is_not(None))


def minutes_between(db: Session, start: date, end: date) -> dict[str, tuple[int, int]]:
    """Minutos e número de sessões por matéria entre dois dias locais (inclusive)."""
    begin, finish = utc_bounds(start, end)
    rows = db.execute(
        _closed(select(StudySession.subject_id, func.sum(StudySession.minutes), func.count()))
        .where(StudySession.started_at >= begin, StudySession.started_at < finish)
        .group_by(StudySession.subject_id)
    ).all()
    return {subject_id: (int(total or 0), count) for subject_id, total, count in rows}


def weekly_progress(db: Session, today: date | None = None, include_archived: bool = False) -> list[SubjectProgress]:
    today = today or date.today()
    start = week_start(today)
    totals = minutes_between(db, start, start + timedelta(days=6))
    last = dict(db.execute(_closed(select(StudySession.subject_id, func.max(StudySession.started_at))).group_by(StudySession.subject_id)).all())
    stmt = select(Subject).order_by(func.lower(Subject.name))
    if not include_archived:
        stmt = stmt.where(Subject.archived.is_(False))
    out = []
    for subject in db.scalars(stmt):
        minutes, count = totals.get(subject.id, (0, 0))
        out.append(SubjectProgress(subject, minutes, count, subject.weekly_target_minutes,
                                   local_day(last[subject.id]) if last.get(subject.id) else None))
    return out


def study_days(db: Session, start: date, end: date) -> set[date]:
    begin, finish = utc_bounds(start, end)
    moments = db.scalars(_closed(select(StudySession.started_at)).where(StudySession.started_at >= begin, StudySession.started_at < finish))
    return {local_day(m) for m in moments}


def study_streak(db: Session, today: date | None = None) -> int:
    """Dias seguidos com estudo até hoje. Hoje ainda sem estudo não quebra a sequência."""
    today = today or date.today()
    days = study_days(db, today - timedelta(days=400), today)
    day = today if today in days else today - timedelta(days=1)
    streak = 0
    while day in days:
        streak += 1
        day -= timedelta(days=1)
    return streak


def find_subjects(db: Session, name: str) -> list[Subject]:
    """Matérias pelo nome: igual, depois começando por, depois contendo (sem acentos)."""
    wanted = normalize(name)
    if not wanted:
        return []
    subjects = list(db.scalars(select(Subject).where(Subject.archived.is_(False))))
    for test in (lambda n: n == wanted, lambda n: n.startswith(wanted) or wanted.startswith(n), lambda n: wanted in n or n in wanted):
        found = [s for s in subjects if test(normalize(s.name))]
        if found:
            return found
    return []
