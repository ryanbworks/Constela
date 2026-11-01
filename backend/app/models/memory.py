"""Memórias: registros persistentes, separados do contexto temporário do modelo."""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, UTCDateTime, new_id, utcnow


class Memory(Base):
    __tablename__ = "memories"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    # Conteúdo original, exatamente como o usuário escreveu.
    content: Mapped[str] = mapped_column(Text)
    # note | event | fact
    kind: Mapped[str] = mapped_column(String(16), default="note")
    # Informação estruturada extraída/confirmada (quando aplicável).
    structured: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    occurred_on: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    # Expressão original da data ("ontem", "semana passada"...).
    occurred_text: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # manual | ai_extraction | chat | import | demo
    source: Mapped[str] = mapped_column(String(32), default="manual")
    # confirmed | interpretation | suggestion
    status: Mapped[str] = mapped_column(String(32), default="confirmed")
    important: Mapped[bool] = mapped_column(Boolean, default=False)
    search_text: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    links: Mapped[list["MemoryEntity"]] = relationship(
        back_populates="memory", cascade="all, delete-orphan", passive_deletes=True
    )
    revisions: Mapped[list["MemoryRevision"]] = relationship(
        back_populates="memory",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="MemoryRevision.created_at",
    )


class MemoryEntity(Base):
    """Associação N:N entre memórias e entidades relacionadas."""

    __tablename__ = "memory_entities"

    memory_id: Mapped[str] = mapped_column(
        ForeignKey("memories.id", ondelete="CASCADE"), primary_key=True
    )
    entity_id: Mapped[str] = mapped_column(
        ForeignKey("entities.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    role: Mapped[str] = mapped_column(String(32), default="mentioned")

    memory: Mapped[Memory] = relationship(back_populates="links")


class MemoryRevision(Base):
    """Histórico de alterações de uma memória (snapshot após cada mudança)."""

    __tablename__ = "memory_revisions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    memory_id: Mapped[str] = mapped_column(
        ForeignKey("memories.id", ondelete="CASCADE"), index=True
    )
    # created | updated
    change_type: Mapped[str] = mapped_column(String(32))
    changed_by: Mapped[str] = mapped_column(String(16), default="user")
    snapshot: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    memory: Mapped[Memory] = relationship(back_populates="revisions")
