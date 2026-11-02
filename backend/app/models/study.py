"""Estudos: matérias e sessões de estudo.

``Subject`` é uma entidade: pode ser citada com ``[[Nome]]`` em notas e no diário, aparece
nos backlinks e na busca por significado. ``StudySession`` é o tempo estudado, vindo do
timer, do chat ou de um registro manual.
"""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import Boolean, Date, Float, ForeignKey, Integer, String, Text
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


CARD_GRADES = ("again", "hard", "good", "easy")
CARD_SOURCES = ("manual", "note", "text", "chat")


class Flashcard(Base):
    """Cartão de repetição espaçada (SM-2). ``due`` é um dia local."""

    __tablename__ = "flashcards"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    subject_id: Mapped[str] = mapped_column(ForeignKey("subjects.id", ondelete="CASCADE"), index=True)
    front: Mapped[str] = mapped_column(Text)
    back: Mapped[str] = mapped_column(Text)
    # De onde veio: manual | note | text | chat. Cards da IA guardam o trecho que os sustenta.
    source_type: Mapped[str] = mapped_column(String(16), default="manual")
    source_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    source_quote: Mapped[str] = mapped_column(Text, default="")
    suspended: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    due: Mapped[date] = mapped_column(Date, index=True)
    interval_days: Mapped[int] = mapped_column(Integer, default=0)
    ease: Mapped[float] = mapped_column(Float, default=2.5)
    reps: Mapped[int] = mapped_column(Integer, default=0)
    lapses: Mapped[int] = mapped_column(Integer, default=0)
    last_reviewed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class CardReview(Base):
    """Cada resposta a um card: alimenta a taxa de acerto da revisão semanal."""

    __tablename__ = "card_reviews"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    card_id: Mapped[str] = mapped_column(ForeignKey("flashcards.id", ondelete="CASCADE"), index=True)
    # again | hard | good | easy
    grade: Mapped[str] = mapped_column(String(8))
    interval_before: Mapped[int] = mapped_column(Integer, default=0)
    interval_after: Mapped[int] = mapped_column(Integer, default=0)
    reviewed_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)


BLOCK_STATUSES = ("planned", "done", "skipped")


class StudyBlock(Base):
    """Bloco de estudo planejado. Com o Google Agenda conectado, vira um evento na agenda
    "Constela · Estudos"; mudanças feitas lá (horário, exclusão) voltam para cá."""

    __tablename__ = "study_blocks"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    subject_id: Mapped[str] = mapped_column(ForeignKey("subjects.id", ondelete="CASCADE"), index=True)
    starts_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    ends_at: Mapped[datetime] = mapped_column(UTCDateTime)
    # planned | done | skipped
    status: Mapped[str] = mapped_column(String(16), default="planned", index=True)
    session_id: Mapped[str | None] = mapped_column(ForeignKey("study_sessions.id", ondelete="SET NULL"), nullable=True)
    google_event_id: Mapped[str | None] = mapped_column(String(200), nullable=True, index=True)
    google_etag: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # Última versão enviada ao Google; ``updated_at`` maior que isto = precisa reenviar.
    synced_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)
