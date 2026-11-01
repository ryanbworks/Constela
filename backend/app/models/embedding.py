"""Vetores semânticos (embeddings) dos itens do Segundo Cérebro.

Cada item indexável (memória, pessoa, nota, entrada do diário...) tem no máximo um
vetor por tipo/identificador. O ``content_hash`` guarda o hash do texto e do modelo
usados: se nenhum dos dois mudar, o item não é reprocessado.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Integer, LargeBinary, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, UTCDateTime, new_id, utcnow


class Embedding(Base):
    __tablename__ = "embeddings"
    __table_args__ = (UniqueConstraint("owner_type", "owner_id", name="uq_embedding_owner"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    # memory | person | note | journal | decision | project | goal ...
    owner_type: Mapped[str] = mapped_column(String(16), index=True)
    owner_id: Mapped[str] = mapped_column(String(32))
    model: Mapped[str] = mapped_column(String(100))
    dim: Mapped[int] = mapped_column(Integer)
    # float32 little-endian, normalizado (norma 1): similaridade = produto escalar.
    vector: Mapped[bytes] = mapped_column(LargeBinary)
    content_hash: Mapped[str] = mapped_column(String(64))
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)
