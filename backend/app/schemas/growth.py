"""Esquemas de projetos, tarefas, metas, hábitos e contatos."""

from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, Field

from app.schemas.brain import BacklinkOut, EntityRefOut
from app.schemas.common import Name, Schema, _clean_text
from app.schemas.people import PersonRef

Body = Annotated[str, Field(max_length=20000), AfterValidator(_clean_text)]
Area = Annotated[str, Field(max_length=80), AfterValidator(_clean_text)]
ProjectKind = Literal["project", "area"]
ProjectStatus = Literal["active", "paused", "done", "archived"]
GoalStatus = Literal["active", "paused", "achieved", "abandoned"]
Cadence = Literal["daily", "weekly"]
HabitKind = Literal["build", "avoid"]


# ------------------------------------------------------------------ projetos
class ProjectCreate(Schema):
    name: Name
    description: Body = ""
    kind: ProjectKind = "project"
    status: ProjectStatus = "active"
    life_area: Area | None = None
    due_on: date | None = None


class ProjectUpdate(Schema):
    name: Name | None = None
    description: Body | None = None
    kind: ProjectKind | None = None
    status: ProjectStatus | None = None
    life_area: Area | None = None
    due_on: date | None = None


class ProjectSummary(Schema):
    id: str
    name: str
    kind: str
    status: str
    life_area: str | None
    due_on: date | None
    open_tasks: int
    done_tasks: int
    goal_count: int
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None


class TaskOut(Schema):
    id: str
    title: str
    notes: str
    project: EntityRefOut | None
    due_on: date | None
    done: bool
    done_at: datetime | None
    source: str
    created_at: datetime


class GoalSummary(Schema):
    id: str
    name: str
    status: str
    life_area: str | None
    target_date: date | None
    progress: int
    project: EntityRefOut | None
    habit_count: int
    created_at: datetime
    updated_at: datetime
    achieved_at: datetime | None


class ProjectDetail(ProjectSummary):
    description: str
    link_targets: dict[str, EntityRefOut]
    tasks: list[TaskOut]
    goals: list[GoalSummary]
    backlinks: list[BacklinkOut]


# -------------------------------------------------------------------- tarefas
class TaskCreate(Schema):
    title: Name
    notes: Body = ""
    project_id: str | None = Field(None, max_length=32)
    due_on: date | None = None


class TaskUpdate(Schema):
    title: Name | None = None
    notes: Body | None = None
    project_id: str | None = Field(None, max_length=32)
    due_on: date | None = None
    done: bool | None = None


# ---------------------------------------------------------------------- metas
class GoalCreate(Schema):
    name: Name
    description: Body = ""
    why: Body = ""
    status: GoalStatus = "active"
    life_area: Area | None = None
    target_date: date | None = None
    progress: int = Field(0, ge=0, le=100)
    project_id: str | None = Field(None, max_length=32)


class GoalUpdate(Schema):
    name: Name | None = None
    description: Body | None = None
    why: Body | None = None
    status: GoalStatus | None = None
    life_area: Area | None = None
    target_date: date | None = None
    progress: int | None = Field(None, ge=0, le=100)
    project_id: str | None = Field(None, max_length=32)


class HabitDay(Schema):
    day: date
    done: bool


class HabitOut(Schema):
    id: str
    name: str
    description: str
    cadence: str
    target: int
    goal: EntityRefOut | None
    active: bool
    streak: int
    done_today: bool
    period_done: int
    period_target: int
    completion_rate: float
    recent: list[HabitDay]
    total_checks: int
    created_at: datetime
    kind: str = "build"
    last_slip: date | None = None


class GoalDetail(GoalSummary):
    description: str
    why: str
    link_targets: dict[str, EntityRefOut]
    habits: list[HabitOut]
    backlinks: list[BacklinkOut]


# -------------------------------------------------------------------- hábitos
class HabitCreate(Schema):
    name: Name
    description: Body = ""
    cadence: Cadence = "daily"
    target: int = Field(1, ge=1, le=7)
    goal_id: str | None = Field(None, max_length=32)
    kind: HabitKind = "build"


class HabitUpdate(Schema):
    name: Name | None = None
    description: Body | None = None
    cadence: Cadence | None = None
    target: int | None = Field(None, ge=1, le=7)
    goal_id: str | None = Field(None, max_length=32)
    active: bool | None = None


class HabitSlipIn(Schema):
    """Recaída num hábito de evitar, com o motivo (o que estava sentindo, onde estava...)."""

    day: date | None = None
    note: Annotated[str, Field(max_length=300), AfterValidator(_clean_text)] = ""


class HabitCheckIn(Schema):
    day: date | None = None
    # None alterna; true/false fixa o estado.
    done: bool | None = None
    note: Annotated[str, Field(max_length=300), AfterValidator(_clean_text)] | None = None


# ------------------------------------------------------------------- contatos
class ContactedIn(Schema):
    day: date | None = None


class ReconnectItem(Schema):
    person: PersonRef
    contact_every_days: int
    last_contact: date | None
    days_since_contact: int | None
    contact_overdue_days: int
