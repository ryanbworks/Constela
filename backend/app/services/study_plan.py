"""Planejador da semana de estudos: determinístico, no servidor.

Junta o que falta de cada matéria (meta da semana − já estudado − blocos já planejados), as
janelas em que o usuário prefere estudar e os horários ocupados (compromissos do Google e
blocos existentes), e distribui blocos de 25 a 50 minutos. Nada é gravado aqui: o resultado é
uma proposta que o usuário confirma.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import utcnow
from app.models import AppSetting, StudyBlock
from app.services.growth import week_start
from app.services.study import weekly_progress

SETTINGS_KEY = "study_plan"
MIN_BLOCK = 25
MAX_BLOCK = 50
SHORT_BLOCK = 15  # o resto final de uma matéria pode ficar menor
BREAK = 10
# Segunda (0) a domingo (6): dias úteis à noite, fim de semana de manhã.
DEFAULT_WINDOWS = {str(d): [["19:00", "22:00"]] for d in range(5)} | {"5": [["10:00", "12:00"]], "6": [["10:00", "12:00"]]}


def load_windows(db: Session) -> dict[str, list[list[str]]]:
    row = db.get(AppSetting, SETTINGS_KEY)
    if row and isinstance(row.value, dict) and isinstance(row.value.get("windows"), dict):
        return row.value["windows"]
    return DEFAULT_WINDOWS


def save_windows(db: Session, windows: dict[str, list[list[str]]]) -> None:
    row = db.get(AppSetting, SETTINGS_KEY)
    if row:
        row.value = {**(row.value if isinstance(row.value, dict) else {}), "windows": windows}
    else:
        db.add(AppSetting(key=SETTINGS_KEY, value={"windows": windows}))
    db.flush()


@dataclass
class Proposal:
    subject_id: str
    subject: str
    starts_at: datetime
    ends_at: datetime

    @property
    def minutes(self) -> int:
        return round((self.ends_at - self.starts_at).total_seconds() / 60)


def _local(day: date, hhmm: str) -> datetime:
    h, m = (int(x) for x in hhmm.split(":"))
    return datetime.combine(day, time(h, m)).astimezone(timezone.utc)


def _ceil_quarter(moment: datetime) -> datetime:
    moment = moment.replace(second=0, microsecond=0)
    extra = (-moment.minute) % 15
    return moment + timedelta(minutes=extra)


def _free(start: datetime, end: datetime, busy: list[tuple[datetime, datetime]]) -> list[tuple[datetime, datetime]]:
    """A janela [start, end) menos os intervalos ocupados."""
    free = [(start, end)]
    for b_start, b_end in sorted(busy):
        nxt = []
        for f_start, f_end in free:
            if b_end <= f_start or b_start >= f_end:
                nxt.append((f_start, f_end))
                continue
            if b_start > f_start:
                nxt.append((f_start, b_start))
            if b_end < f_end:
                nxt.append((b_end, f_end))
        free = nxt
    return [(s, e) for s, e in free if e > s]


def remaining_minutes(db: Session, today: date, now: datetime) -> dict[str, tuple[str, int]]:
    """Por matéria: (nome, minutos que faltam na semana descontando blocos já planejados)."""
    start = week_start(today)
    week_end = datetime.combine(start + timedelta(days=7), time.min).astimezone(timezone.utc)
    planned: dict[str, int] = {}
    for block in db.scalars(select(StudyBlock).where(StudyBlock.status == "planned", StudyBlock.starts_at >= now, StudyBlock.starts_at < week_end)):
        planned[block.subject_id] = planned.get(block.subject_id, 0) + round((block.ends_at - block.starts_at).total_seconds() / 60)
    out = {}
    for item in weekly_progress(db, today):
        left = item.remaining - planned.get(item.subject.id, 0)
        if item.target and left > 0:
            out[item.subject.id] = (item.subject.name, left)
    return out


def plan_week(db: Session, busy: list[tuple[datetime, datetime]], today: date | None = None, now: datetime | None = None) -> list[Proposal]:
    now = now or utcnow()
    today = today or now.astimezone().date()
    left = {sid: [name, minutes] for sid, (name, minutes) in remaining_minutes(db, today, now).items()}
    if not left:
        return []
    windows = load_windows(db)
    taken = list(busy)
    taken += [(b.starts_at, b.ends_at) for b in db.scalars(select(StudyBlock).where(StudyBlock.status == "planned", StudyBlock.ends_at > now))]
    proposals: list[Proposal] = []
    sunday = week_start(today) + timedelta(days=6)
    day = today
    while day <= sunday and any(m >= SHORT_BLOCK for _, m in left.values()):
        used_today: set[str] = set()
        for start_s, end_s in windows.get(str(day.weekday()), []):
            start, end = _local(day, start_s), _local(day, end_s)
            if day == today:
                start = max(start, _ceil_quarter(now + timedelta(minutes=5)))
            for f_start, f_end in _free(start, end, taken):
                cursor = f_start
                while True:
                    room = round((f_end - cursor).total_seconds() / 60)
                    # Prefere quem mais falta e ainda não estudou neste dia (variedade).
                    candidates = sorted(
                        (sid for sid, (_, m) in left.items() if m >= SHORT_BLOCK),
                        key=lambda sid: (sid in used_today, -left[sid][1]),
                    )
                    choice = None
                    for sid in candidates:
                        want = left[sid][1]
                        # Cabe um bloco inteiro, um bloco menor (mínimo 25 min) ou o resto final da matéria.
                        fit = min(MAX_BLOCK, want, room - room % 5)
                        if fit >= MIN_BLOCK or (fit == want and fit >= SHORT_BLOCK):
                            choice = (sid, fit)
                            break
                    if choice is None:
                        break
                    sid, length = choice
                    block = Proposal(sid, left[sid][0], cursor, cursor + timedelta(minutes=length))
                    proposals.append(block)
                    taken.append((block.starts_at, block.ends_at))
                    left[sid][1] -= length
                    used_today.add(sid)
                    cursor = block.ends_at + timedelta(minutes=BREAK)
                    if cursor >= f_end:
                        break
        day += timedelta(days=1)
    return proposals
