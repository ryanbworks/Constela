"""Esquemas do registro de decisões, das revisões periódicas, do resurfacing e do painel Hoje."""

from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, Field

from app.schemas.brain import EntityRefOut
from app.schemas.common import Schema, _clean_text, _non_empty
from app.schemas.growth import HabitOut, ReconnectItem, TaskOut
from app.schemas.memories import BirthdayItem

Body = Annotated[str, Field(max_length=20000), AfterValidator(_clean_text)]
Title = Annotated[str, Field(min_length=1, max_length=300), AfterValidator(_clean_text), AfterValidator(_non_empty)]
OutcomeRating = Literal["better", "as_expected", "worse"]
Period = Literal["week", "month"]


# ------------------------------------------------------------------ decisões
class DecisionCreate(Schema):
    title: Title
    context: Body = ""
    options: Body = ""
    choice: Body = ""
    reasoning: Body = ""
    expected: Body = ""
    decided_on: date | None = None
    review_on: date | None = None


class DecisionUpdate(Schema):
    title: Title | None = None
    context: Body | None = None
    options: Body | None = None
    choice: Body | None = None
    reasoning: Body | None = None
    expected: Body | None = None
    decided_on: date | None = None
    review_on: date | None = None
    outcome: Body | None = None
    outcome_rating: OutcomeRating | None = None
    lesson: Body | None = None


class DecisionReviewIn(Schema):
    outcome: Body = ""
    outcome_rating: OutcomeRating
    lesson: Body = ""


class DecisionSummary(Schema):
    id: str
    title: str
    status: str
    decided_on: date
    review_on: date | None
    due: bool
    days_until_review: int | None
    outcome_rating: str | None
    created_at: datetime
    reviewed_at: datetime | None


class DecisionOut(DecisionSummary):
    context: str
    options: str
    choice: str
    reasoning: str
    expected: str
    outcome: str
    lesson: str
    links: list[EntityRefOut]
    link_targets: dict[str, EntityRefOut]
    missing_links: list[str]
    updated_at: datetime


# ------------------------------------------------------------------ revisões
class ReviewCreate(Schema):
    period: Period = "week"
    # Qualquer dia dentro do período desejado (padrão: o período mais recente já encerrado).
    day: date | None = None


class ReviewSummary(Schema):
    id: str
    period: str
    start: date
    end: date
    status: str
    journal_entries: int
    mood_avg: float | None
    habit_rate: float | None
    created_at: datetime
    updated_at: datetime


class ReviewFact(Schema):
    label: str
    ref: str
    text: str
    href: str | None = None


class ReviewOut(ReviewSummary):
    stats: dict
    content: str
    facts: list[ReviewFact]
    error: str | None
    model: str | None


# --------------------------------------------------------------- resurfacing
class PersonMini(Schema):
    id: str
    name: str


class OnThisDayItem(Schema):
    type: Literal["journal", "memory"]
    id: str
    title: str
    snippet: str
    href: str
    date: date
    years_ago: int
    people: list[PersonMini]


class RediscoverItem(Schema):
    id: str
    title: str
    kind: str
    snippet: str
    href: str
    pinned: bool
    created_at: datetime
    age_days: int


class ResurfaceOut(Schema):
    on_this_day: list[OnThisDayItem]
    rediscover: RediscoverItem | None


# ---------------------------------------------------------------------- hoje
class TodayOut(Schema):
    date: date
    journal_written: bool
    prompt: str
    habits: list[HabitOut]
    tasks_due: list[TaskOut]
    decisions_due: list[DecisionSummary]
    reconnect: list[ReconnectItem]
    birthdays: list[BirthdayItem]
    on_this_day: list[OnThisDayItem]
    rediscover: RediscoverItem | None
    latest_review: ReviewSummary | None
