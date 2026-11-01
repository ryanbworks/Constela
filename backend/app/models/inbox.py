"""Caixa de entrada: capturas rápidas que ainda não foram organizadas."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, UTCDateTime, new_id, utcnow


class InboxItem(Base):
    __tablename__ = "inbox_items"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    content: Mapped[str] = mapped_column(Text, default="")
    title: Mapped[str | None] = mapped_column(String(300), nullable=True)
    url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # manual | share
    source: Mapped[str] = mapped_column(String(16), default="manual")
    # open | processed  (descartar apaga o item: texto descartado não fica guardado)
    status: Mapped[str] = mapped_column(String(16), default="open", index=True)
    # Sugestão da IA: {"type", "title", "tags", "reason", "people"}; o usuário sempre confirma.
    suggestion: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # O que o item virou: note | journal | memory | task
    processed_type: Mapped[str | None] = mapped_column(String(16), nullable=True)
    processed_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    processed_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
