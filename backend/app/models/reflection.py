"""Reflexão: registro de decisões e revisões periódicas (semanais e mensais)."""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import JSON, Date, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, UTCDateTime, new_id, utcnow

OUTCOME_RATINGS = ("better", "as_expected", "worse")


class Decision(Base):
    """Uma decisão registrada no momento em que foi tomada, para ser revisada depois.

    Comparar o que se esperava com o que aconteceu é a forma mais honesta de aprender
    com as próprias escolhas (e de separar decisão boa de resultado bom).
    """

    __tablename__ = "decisions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    title: Mapped[str] = mapped_column(String(300))
    context: Mapped[str] = mapped_column(Text, default="")
    options: Mapped[str] = mapped_column(Text, default="")
    choice: Mapped[str] = mapped_column(Text, default="")
    reasoning: Mapped[str] = mapped_column(Text, default="")
    expected: Mapped[str] = mapped_column(Text, default="")
    decided_on: Mapped[date] = mapped_column(Date)
    review_on: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    # open | reviewed
    status: Mapped[str] = mapped_column(String(16), default="open", index=True)
    outcome: Mapped[str] = mapped_column(Text, default="")
    # better | as_expected | worse
    outcome_rating: Mapped[str | None] = mapped_column(String(16), nullable=True)
    lesson: Mapped[str] = mapped_column(Text, default="")
    reviewed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    search_text: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class Review(Base):
    """Revisão de um período: estatísticas calculadas pelo servidor + reflexão da IA (opcional)."""

    __tablename__ = "reviews"
    __table_args__ = (UniqueConstraint("period", "start", name="uq_review_period"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    # week | month
    period: Mapped[str] = mapped_column(String(8))
    start: Mapped[date] = mapped_column(Date)
    end: Mapped[date] = mapped_column(Date)
    stats: Mapped[dict] = mapped_column(JSON, default=dict)
    # Reflexão em markdown, com citações [F1] que apontam para ``facts``.
    content: Mapped[str] = mapped_column(Text, default="")
    facts: Mapped[list] = mapped_column(JSON, default=list)
    # pending | ready | stats_only | failed
    status: Mapped[str] = mapped_column(String(16), default="pending")
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)
