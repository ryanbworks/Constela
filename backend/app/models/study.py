"""Estudos: matérias e sessões de estudo.

``Subject`` é uma entidade: pode ser citada com ``[[Nome]]`` em notas e no diário, aparece
nos backlinks e na busca por significado. ``StudySession`` é o tempo estudado, vindo do
timer, do chat ou de um registro manual.
"""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import Boolean, Date, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, UTCDateTime, new_id, utcnow
from app.models.entity import Entity

SESSION_SOURCES = ("timer", "chat", "manual", "calendar")


class Subject(Entity):
    """Matéria ou assunto de estudo (Inglês, Cálculo, Violão...)."""

    __tablename__ = "subjects"

    id: Mapped[str] = mapped_column(ForeignKey("entities.id", ondelete="CASCADE"), primary_key=True)
    description: Mapped[str] = mapped_column(Text, default="")
    goal_id: Mapped[str | None] = mapped_column(ForeignKey("goals.id", ondelete="SET NULL"), nullable=True)
    # Meta de tempo por semana (segunda a domingo). 0 = sem meta.
    weekly_target_minutes: Mapped[int] = mapped_column(Integer, default=0)
    exam_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    archived: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    __mapper_args__ = {"polymorphic_identity": "subject"}


class StudySession(Base):
    """Tempo estudado. Com ``ended_at`` vazio, é o timer que está rodando agora."""

    __tablename__ = "study_sessions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    subject_id: Mapped[str] = mapped_column(ForeignKey("subjects.id", ondelete="CASCADE"), index=True)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    ended_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True, index=True)
    minutes: Mapped[int] = mapped_column(Integer, default=0)
    # timer | chat | manual | calendar
    source: Mapped[str] = mapped_column(String(16), default="manual")
    # Como foi a concentração (1 a 5), se o usuário disser.
    focus: Mapped[int | None] = mapped_column(Integer, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    # Timer esquecido aberto e fechado pelo servidor: os minutos precisam ser conferidos.
    auto_closed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
