"""Desenvolvimento pessoal: projetos e áreas (PARA), tarefas, metas, hábitos e check-ins.

``Project`` e ``Goal`` são entidades: podem ser citados com ``[[Nome]]`` em notas e no
diário, aparecem nos backlinks e na busca por significado. ``Task``, ``Habit`` e
``HabitCheck`` são registros simples ligados a eles.
"""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import Boolean, Date, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, UTCDateTime, new_id, utcnow
from app.models.entity import Entity

PROJECT_KINDS = ("project", "area")
PROJECT_STATUSES = ("active", "paused", "done", "archived")
GOAL_STATUSES = ("active", "paused", "achieved", "abandoned")
HABIT_CADENCES = ("daily", "weekly")
# build: algo a fazer (o check-in é "fiz"); avoid: algo a evitar (o check-in é uma recaída).
HABIT_KINDS = ("build", "avoid")


class Project(Entity):
    """Projeto (tem fim) ou área de responsabilidade contínua (Saúde, Finanças...)."""

    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(ForeignKey("entities.id", ondelete="CASCADE"), primary_key=True)
    description: Mapped[str] = mapped_column(Text, default="")
    # project | area
    kind: Mapped[str] = mapped_column(String(16), default="project", index=True)
    # active | paused | done | archived
    status: Mapped[str] = mapped_column(String(16), default="active", index=True)
    # Área da vida (do perfil "Eu"), livre: "Carreira", "Saúde"...
    life_area: Mapped[str | None] = mapped_column(String(80), nullable=True)
    due_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)

    __mapper_args__ = {"polymorphic_identity": "project"}


class Goal(Entity):
    __tablename__ = "goals"

    id: Mapped[str] = mapped_column(ForeignKey("entities.id", ondelete="CASCADE"), primary_key=True)
    description: Mapped[str] = mapped_column(Text, default="")
    # A motivação ("por quê") é o que sustenta a meta nos dias difíceis.
    why: Mapped[str] = mapped_column(Text, default="")
    # active | paused | achieved | abandoned
    status: Mapped[str] = mapped_column(String(16), default="active", index=True)
    life_area: Mapped[str | None] = mapped_column(String(80), nullable=True)
    target_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    progress: Mapped[int] = mapped_column(Integer, default=0)
    project_id: Mapped[str | None] = mapped_column(ForeignKey("projects.id", ondelete="SET NULL"), nullable=True)
    achieved_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)

    __mapper_args__ = {"polymorphic_identity": "goal"}


class Task(Base):
    __tablename__ = "tasks"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    title: Mapped[str] = mapped_column(String(300))
    notes: Mapped[str] = mapped_column(Text, default="")
    project_id: Mapped[str | None] = mapped_column(ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True)
    due_on: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    done: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    done_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    # manual | inbox
    source: Mapped[str] = mapped_column(String(16), default="manual")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class Habit(Base):
    __tablename__ = "habits"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    # daily | weekly
    cadence: Mapped[str] = mapped_column(String(16), default="daily")
    # Vezes por período (diário: 1; semanal: 1 a 7).
    target: Mapped[int] = mapped_column(Integer, default=1)
    goal_id: Mapped[str | None] = mapped_column(ForeignKey("goals.id", ondelete="SET NULL"), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    kind: Mapped[str] = mapped_column(String(8), default="build")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    checks: Mapped[list["HabitCheck"]] = relationship(
        back_populates="habit", cascade="all, delete-orphan", passive_deletes=True, order_by="HabitCheck.day"
    )


class HabitCheck(Base):
    __tablename__ = "habit_checks"
    __table_args__ = (UniqueConstraint("habit_id", "day", name="uq_habit_check_day"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    habit_id: Mapped[str] = mapped_column(ForeignKey("habits.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    habit: Mapped[Habit] = relationship(back_populates="checks")
