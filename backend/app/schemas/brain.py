"""Esquemas do segundo cérebro: notas, links, backlinks e diário."""

from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, Field

from app.schemas.common import Name, Schema, TagList, _clean_text

NoteKind = Literal["note", "idea", "reference", "reflection"]
Body = Annotated[str, Field(max_length=50000), AfterValidator(_clean_text)]
Url = Annotated[str, Field(max_length=500), AfterValidator(_clean_text)]
Scale = Annotated[int, Field(ge=1, le=5)]


class EntityRefOut(Schema):
    id: str
    type: str
    type_label: str
    name: str
    href: str


class BacklinkOut(Schema):
    source_type: str
    type_label: str
    id: str
    title: str
    snippet: str
    href: str
    date: str | None = None


# --------------------------------------------------------------------- notas
class NoteCreate(Schema):
    title: Name
    body: Body = ""
    kind: NoteKind = "note"
    tags: TagList = Field(default_factory=list)
    pinned: bool = False
    source_url: Url | None = None


class NoteUpdate(Schema):
    title: Name | None = None
    body: Body | None = None
    kind: NoteKind | None = None
    tags: TagList | None = None
    pinned: bool | None = None
    archived: bool | None = None
    source_url: Url | None = None


class NoteSummary(Schema):
    id: str
    title: str
    kind: str
    tags: list[str]
    pinned: bool
    archived: bool
    excerpt: str
    source_url: str | None
    source: str
    backlink_count: int
    created_at: datetime
    updated_at: datetime


class NoteDetail(NoteSummary):
    body: str
    links: list[EntityRefOut]
    # Nome citado em [[...]] (sem acentos, minúsculo) → entidade, para renderizar o texto.
    link_targets: dict[str, EntityRefOut]
    missing_links: list[str]
    backlinks: list[BacklinkOut]


class NotePage(Schema):
    items: list[NoteSummary]
    total: int


class TagCount(Schema):
    tag: str
    count: int


# -------------------------------------------------------------------- diário
class JournalUpsert(Schema):
    content: Body = ""
    mood: Scale | None = None
    energy: Scale | None = None
    prompt: Annotated[str, Field(max_length=300), AfterValidator(_clean_text)] | None = None
    tags: TagList = Field(default_factory=list)


class JournalOut(Schema):
    id: str
    day: date
    content: str
    mood: int | None
    energy: int | None
    prompt: str | None
    tags: list[str]
    links: list[EntityRefOut]
    link_targets: dict[str, EntityRefOut]
    missing_links: list[str]
    created_at: datetime
    updated_at: datetime


class JournalPage(Schema):
    items: list[JournalOut]
    total: int


class JournalDay(Schema):
    day: date
    mood: int | None
    energy: int | None
    has_entry: bool


class JournalStats(Schema):
    days: int
    series: list[JournalDay]
    entries: int
    streak: int
    mood_avg: float | None
    energy_avg: float | None
    total_entries: int


class JournalPrompt(Schema):
    prompt: str
    source: Literal["curated", "ai"]
