"""Segundo cérebro: notas, entradas do diário e links entre itens.

``Note`` é uma entidade (como ``Person``): compartilha a base do grafo, pode ser alvo de links
``[[Título]]`` e participa de relacionamentos. ``JournalEntry`` é um registro datado
(um por dia). ``Link`` guarda, para cada texto, as entidades citadas com ``[[...]]``:
é a base dos *backlinks* ("mencionado em").
"""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, UTCDateTime, new_id, utcnow
from app.models.entity import Entity

NOTE_KINDS = ("note", "idea", "reference", "reflection")


class Note(Entity):
    __tablename__ = "notes"

    id: Mapped[str] = mapped_column(ForeignKey("entities.id", ondelete="CASCADE"), primary_key=True)
    body: Mapped[str] = mapped_column(Text, default="")
    # note | idea | reference | reflection
    kind: Mapped[str] = mapped_column(String(16), default="note", index=True)
    tags: Mapped[list[str]] = mapped_column(JSON, default=list)
    pinned: Mapped[bool] = mapped_column(Boolean, default=False)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    source_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    __mapper_args__ = {"polymorphic_identity": "note"}


class JournalEntry(Base):
    """Entrada do diário: uma por dia, editável, com humor e energia opcionais (1 a 5)."""

    __tablename__ = "journal_entries"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    day: Mapped[date] = mapped_column(Date, unique=True, index=True)
    content: Mapped[str] = mapped_column(Text, default="")
    mood: Mapped[int | None] = mapped_column(Integer, nullable=True)
    energy: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Pergunta do dia respondida nesta entrada (quando houver).
    prompt: Mapped[str | None] = mapped_column(String(300), nullable=True)
    tags: Mapped[list[str]] = mapped_column(JSON, default=list)
    search_text: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class Link(Base):
    """Uma entidade citada com ``[[Nome]]`` dentro de um texto (nota, diário, decisão...)."""

    __tablename__ = "links"
    __table_args__ = (UniqueConstraint("source_type", "source_id", "target_id", name="uq_link"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    # note | journal | decision | project | goal
    source_type: Mapped[str] = mapped_column(String(16), index=True)
    source_id: Mapped[str] = mapped_column(String(32), index=True)
    target_id: Mapped[str] = mapped_column(ForeignKey("entities.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
