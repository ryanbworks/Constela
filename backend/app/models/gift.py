"""Histórico de presentes dados ou recebidos."""

from __future__ import annotations

from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import Date, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, UTCDateTime, new_id, utcnow

if TYPE_CHECKING:
    from app.models.entity import Person


class Gift(Base):
    __tablename__ = "gifts"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    person_id: Mapped[str] = mapped_column(ForeignKey("people.id", ondelete="CASCADE"), index=True)
    description: Mapped[str] = mapped_column(String(300))
    # given (eu dei) | received (eu recebi)
    direction: Mapped[str] = mapped_column(String(16), default="given")
    occasion: Mapped[str | None] = mapped_column(String(200), nullable=True)
    given_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    price: Mapped[float | None] = mapped_column(Float, nullable=True)
    reaction: Mapped[str | None] = mapped_column(Text, nullable=True)
    memory_id: Mapped[str | None] = mapped_column(
        ForeignKey("memories.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    person: Mapped["Person"] = relationship(back_populates="gifts")
