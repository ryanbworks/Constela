"""Relacionamentos tipados entre entidades (arestas do mapa mental)."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, UTCDateTime, new_id, utcnow
from app.models.entity import Entity

RELATIONSHIP_TYPES = ("friendship", "family", "work", "romantic", "acquaintance", "other")


class Relationship(Base):
    __tablename__ = "relationships"
    __table_args__ = (CheckConstraint("source_id <> target_id", name="ck_relationship_not_self"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    source_id: Mapped[str] = mapped_column(
        ForeignKey("entities.id", ondelete="CASCADE"), index=True
    )
    target_id: Mapped[str] = mapped_column(
        ForeignKey("entities.id", ondelete="CASCADE"), index=True
    )
    type: Mapped[str] = mapped_column(String(32), default="friendship")
    # Rótulo livre e específico: "irmã de", "chefe de", "colega de faculdade"...
    label: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # Se verdadeiro, a relação vale de source -> target (ex.: "mãe de").
    directed: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(32), default="confirmed")
    source: Mapped[str] = mapped_column(String(32), default="manual")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    memory_id: Mapped[str | None] = mapped_column(
        ForeignKey("memories.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    source_entity: Mapped[Entity] = relationship(foreign_keys=[source_id])
    target_entity: Mapped[Entity] = relationship(foreign_keys=[target_id])
