"""Esquemas de estudos: matérias, sessões, timer e resumo da semana."""

from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, Field

from app.schemas.brain import BacklinkOut, EntityRefOut
from app.schemas.common import Name, Schema, _clean_text

Body = Annotated[str, Field(max_length=20000), AfterValidator(_clean_text)]
Notes = Annotated[str, Field(max_length=2000), AfterValidator(_clean_text)]
WeeklyMinutes = Annotated[int, Field(ge=0, le=7 * 24 * 60)]
Focus = Annotated[int, Field(ge=1, le=5)]


class SubjectCreate(Schema):
    name: Name
    description: Body = ""
    goal_id: str | None = Field(None, max_length=32)
    weekly_target_minutes: WeeklyMinutes = 0
    exam_date: date | None = None


class SubjectUpdate(Schema):
    name: Name | None = None
    description: Body | None = None
    goal_id: str | None = Field(None, max_length=32)
    weekly_target_minutes: WeeklyMinutes | None = None
    exam_date: date | None = None
    archived: bool | None = None


class SubjectOut(Schema):
    id: str
    name: str
    description: str
    goal: EntityRefOut | None
    weekly_target_minutes: int
    exam_date: date | None
    archived: bool
    week_minutes: int
    week_sessions: int
    remaining_minutes: int
    last_studied: date | None
    created_at: datetime
    cards_total: int = 0
    cards_due: int = 0


class SessionOut(Schema):
    id: str
    subject: EntityRefOut
    started_at: datetime
    ended_at: datetime | None
    minutes: int
    source: str
    focus: int | None
    notes: str
    auto_closed: bool
    running: bool


class SessionCreate(Schema):
    subject_id: str = Field(max_length=32)
    minutes: Annotated[int, Field(ge=1, le=12 * 60)]
    day: date | None = None
    notes: Notes = ""
    focus: Focus | None = None


class SessionUpdate(Schema):
    minutes: Annotated[int, Field(ge=1, le=12 * 60)] | None = None
    notes: Notes | None = None
    focus: Focus | None = None


class TimerStart(Schema):
    subject_id: str = Field(max_length=32)


class TimerStop(Schema):
    focus: Focus | None = None
    notes: Notes = ""


class TimerOut(Schema):
    active: SessionOut | None
    # Sessão encerrada nesta chamada (o timer anterior, ou o que acabou de parar).
    finished: SessionOut | None = None
    # Timer esquecido aberto que o servidor encerrou: os minutos precisam ser conferidos.
    auto_closed: SessionOut | None = None


class StudySummary(Schema):
    week_start: date
    week_end: date
    total_minutes: int
    target_minutes: int
    streak: int
    days_studied: list[date]
    subjects: list[SubjectOut]
    today: list[SessionOut]
    active: SessionOut | None
    cards_due: int = 0


class SubjectDetail(SubjectOut):
    sessions: list[SessionOut]
    total_minutes: int
    backlinks: list[BacklinkOut]


# ------------------------------------------------------------------ flashcards
CardText = Annotated[str, Field(min_length=1, max_length=2000), AfterValidator(_clean_text)]
Grade = Literal["again", "hard", "good", "easy"]


class CardCreate(Schema):
    subject_id: str = Field(max_length=32)
    front: CardText
    back: CardText


class CardUpdate(Schema):
    front: CardText | None = None
    back: CardText | None = None
    subject_id: str | None = Field(None, max_length=32)
    suspended: bool | None = None


class CardOut(Schema):
    id: str
    subject: EntityRefOut
    front: str
    back: str
    source_type: str
    source_id: str | None
    source_quote: str
    suspended: bool
    due: date
    interval_days: int
    reps: int
    lapses: int
    last_reviewed_at: datetime | None
    created_at: datetime
    # Em quantos dias o card volta para cada resposta (again/hard/good/easy).
    next_intervals: dict[str, int]


class CardReviewIn(Schema):
    grade: Grade


class CardCheckIn(Schema):
    answer: Annotated[str, Field(max_length=2000)] = ""


class AIUsed(Schema):
    kind: str
    label: str
    model: str


class CardCheckOut(Schema):
    grade: Grade
    feedback: str
    ai: AIUsed | None


class GeneratedCard(Schema):
    front: str
    back: str
    quote: str


class CardGenerateIn(Schema):
    note_id: str | None = Field(None, max_length=32)
    text: Annotated[str, Field(max_length=20000)] = ""
    max_cards: Annotated[int, Field(ge=1, le=20)] = 12


class CardGenerateOut(Schema):
    cards: list[GeneratedCard]
    dropped: int
    ai: AIUsed | None


class CardBatchIn(Schema):
    subject_id: str = Field(max_length=32)
    source_type: Literal["note", "text"] = "text"
    source_id: str | None = Field(None, max_length=32)
    cards: Annotated[list[GeneratedCard], Field(min_length=1, max_length=50)]
