"""Entidades: a base de tudo que pode aparecer no grafo do Segundo Cérebro.

``Entity`` usa herança por tabelas unidas (joined table inheritance): cada tipo
(pessoa hoje; lugares, ideias e projetos no futuro) tem sua própria tabela com
campos específicos, compartilhando id, nome, origem e posição no mapa.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import JSON, Boolean, Date, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, UTCDateTime, new_id, utcnow

if TYPE_CHECKING:
    from app.models.gift import Gift


class Entity(Base):
    __tablename__ = "entities"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    type: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(200))
    # Texto normalizado (minúsculo, sem acentos) usado na busca.
    search_text: Mapped[str] = mapped_column(Text, default="", index=False)
    # Origem do registro: manual | ai_extraction | demo | import
    source: Mapped[str] = mapped_column(String(32), default="manual")
    # Posição persistida no mapa mental (None = layout automático).
    graph_x: Mapped[float | None] = mapped_column(Float, nullable=True)
    graph_y: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)

    attributes: Mapped[list["Attribute"]] = relationship(
        back_populates="entity", cascade="all, delete-orphan", passive_deletes=True
    )

    __mapper_args__ = {"polymorphic_on": "type", "polymorphic_identity": "entity"}


class Person(Entity):
    __tablename__ = "people"

    id: Mapped[str] = mapped_column(ForeignKey("entities.id", ondelete="CASCADE"), primary_key=True)
    nicknames: Mapped[list[str]] = mapped_column(JSON, default=list)
    # Categorias livres usadas em filtros e grupos do mapa: "Família", "Trabalho"...
    categories: Mapped[list[str]] = mapped_column(JSON, default=list)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    occupation: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # Data de nascimento em partes: permite saber o aniversário sem saber o ano.
    birth_day: Mapped[int | None] = mapped_column(Integer, nullable=True)
    birth_month: Mapped[int | None] = mapped_column(Integer, nullable=True)
    birth_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    photo_file: Mapped[str | None] = mapped_column(String(200), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False)
    # Frequência de contato desejada ("quero falar a cada N dias") e último contato informado.
    contact_every_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    last_contact_on: Mapped[date | None] = mapped_column(Date, nullable=True)

    gifts: Mapped[list["Gift"]] = relationship(
        back_populates="person", cascade="all, delete-orphan", passive_deletes=True
    )

    __mapper_args__ = {"polymorphic_identity": "person"}


class Attribute(Base):
    """Característica estruturada de uma entidade: interesse, gosto, desgosto, preferência..."""

    __tablename__ = "attributes"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    entity_id: Mapped[str] = mapped_column(
        ForeignKey("entities.id", ondelete="CASCADE"), index=True
    )
    # interest | like | dislike | preference | trait | skill | care | other
    kind: Mapped[str] = mapped_column(String(32), index=True)
    value: Mapped[str] = mapped_column(String(300))
    normalized: Mapped[str] = mapped_column(String(300), default="")
    # confirmed | interpretation | suggestion
    status: Mapped[str] = mapped_column(String(32), default="confirmed")
    source: Mapped[str] = mapped_column(String(32), default="manual")
    memory_id: Mapped[str | None] = mapped_column(
        ForeignKey("memories.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)

    entity: Mapped[Entity] = relationship(back_populates="attributes")

