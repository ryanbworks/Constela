"""Esquemas de memórias, linha do tempo, conflitos, painel e busca."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from pydantic import Field

from app.schemas.common import FactStatus, LongText, MemoryKind, RequiredText, Schema, ShortText
from app.schemas.people import PersonRef, PersonSummary


class MemoryCreate(Schema):
    content: RequiredText
    person_ids: list[str] = Field(default_factory=list, max_length=50)
    kind: MemoryKind = "note"
    occurred_on: date | None = None
    occurred_text: ShortText | None = None
    important: bool = False
    status: FactStatus = "confirmed"


class MemoryUpdate(Schema):
    content: RequiredText | None = None
    person_ids: list[str] | None = Field(None, max_length=50)
    kind: MemoryKind | None = None
    occurred_on: date | None = None
    occurred_text: ShortText | None = None
    important: bool | None = None
    status: FactStatus | None = None


class MemoryRevisionOut(Schema):
    id: str
    change_type: str
    changed_by: str
    snapshot: dict[str, Any]
    created_at: datetime


class MemoryOut(Schema):
    id: str
    content: str
    kind: str
    structured: dict[str, Any] | None
    occurred_on: date | None
    occurred_text: str | None
    source: str
    status: str
    important: bool
    people: list[PersonRef]
    created_at: datetime
    updated_at: datetime


class MemoryDetail(MemoryOut):
    revisions: list[MemoryRevisionOut]


class MemoryPage(Schema):
    items: list[MemoryOut]
    total: int


class TimelineItem(Schema):
    # memory | gift | relationship | person_created
    type: str
    id: str
    date: date
    # True quando a data é a do registro, não a do acontecimento.
    date_is_record: bool
    title: str
    detail: str | None = None
    memory: MemoryOut | None = None


class ConflictOut(Schema):
    id: str
    entity: PersonRef
    field: str
    existing_value: Any
    proposed_value: Any
    memory_id: str | None
    status: str
    resolution: str | None
    created_at: datetime


class ConflictResolve(Schema):
    resolution: Literal["keep_existing", "accept_new", "keep_both"]


class BirthdayItem(Schema):
    person: PersonRef
    date: date
    days_until: int
    turning: int | None


class DashboardOut(Schema):
    people_count: int
    memory_count: int
    relationship_count: int
    recent_memories: list[MemoryOut]
    recent_people: list[PersonSummary]
    upcoming_birthdays: list[BirthdayItem]
    highlights: list[MemoryOut]
    open_conflicts: int
    pending_extractions: int
    has_demo_data: bool


class SearchResult(Schema):
    people: list[PersonSummary]
    memories: list[MemoryOut]


class NoteText(Schema):
    text: LongText
