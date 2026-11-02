"""Esquemas de estudos: matérias, sessões, timer e resumo da semana."""

from __future__ import annotations

from datetime import date, datetime
from typing import Annotated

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


class SubjectDetail(SubjectOut):
    sessions: list[SessionOut]
    total_minutes: int
    backlinks: list[BacklinkOut]
