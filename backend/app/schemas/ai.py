"""Esquemas da IA: extrações, prévias, conversas e recomendações."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import AttributeKind, FactStatus, GiftDirection, LongText, MemoryKind, RelationshipType, RequiredText, Schema
from app.schemas.people import AttributeCreate, BirthDate
from app.schemas.common import Name


class Lenient(BaseModel):
    """A prévia vai e volta do frontend com campos informativos extras: ignorados na entrada."""

    model_config = ConfigDict(extra="ignore")


class ProposalMemory(Lenient):
    content: str = Field("", max_length=20000)
    kind: MemoryKind = "note"
    summary: str | None = Field(None, max_length=300)
    occurred_text: str | None = Field(None, max_length=100)
    occurred_on: str | None = Field(None, max_length=10)
    important: bool = False


class ProposalField(Lenient):
    include: bool = True
    value: str | None = Field(None, max_length=2000)
    day: int | None = Field(None, ge=1, le=31)
    month: int | None = Field(None, ge=1, le=12)
    year: int | None = Field(None, ge=1850, le=2200)
    state: str = "new"


class ProposalAttribute(Lenient):
    kind: AttributeKind
    value: str = Field(min_length=1, max_length=300)
    include: bool = True
    status: FactStatus = "confirmed"
    state: str = "new"


class ProposalGift(Lenient):
    description: str = Field(min_length=1, max_length=300)
    direction: GiftDirection = "given"
    occasion: str | None = Field(None, max_length=200)
    include: bool = True


class ProposalPerson(Lenient):
    key: str = Field(max_length=10)
    name: str = Field(min_length=1, max_length=200)
    action: Literal["create", "link", "ambiguous"]
    match_id: str | None = Field(None, max_length=32)
    include: bool = True
    nicknames: list[str] = Field(default_factory=list, max_length=20)
    categories: list[str] = Field(default_factory=list, max_length=20)
    relation_to_user: str | None = None
    fields: dict[str, ProposalField] = Field(default_factory=dict)
    attributes: list[ProposalAttribute] = Field(default_factory=list, max_length=100)
    gifts: list[ProposalGift] = Field(default_factory=list, max_length=20)
    candidates: list[dict[str, Any]] = Field(default_factory=list)


class ProposalRelationship(Lenient):
    a: str
    b: str
    type: RelationshipType = "other"
    label: str | None = Field(None, max_length=100)
    include: bool = True
    state: str = "new"
    status: FactStatus = "confirmed"


class Proposal(Lenient):
    save_memory: bool = False
    memory: ProposalMemory
    people: list[ProposalPerson] = Field(default_factory=list, max_length=30)
    relationships: list[ProposalRelationship] = Field(default_factory=list, max_length=60)
    uncertain: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class ExtractRequest(Schema):
    text: RequiredText
    person_ids: list[str] = Field(default_factory=list, max_length=30)
    save_memory: bool = False


class PersonQuestionsRequest(Schema):
    person_id: str | None = Field(None, min_length=1, max_length=32)
    name: str = Field("", max_length=200)
    context: str = Field("", max_length=20000)


class PersonQuestionsResponse(Schema):
    questions: list[str] = Field(min_length=1, max_length=5)


class OrganizePersonRequest(Schema):
    name: Name
    text: RequiredText


class OrganizedPerson(Schema):
    occupation: str | None = None
    description: str | None = None
    nicknames: list[str] = Field(default_factory=list)
    categories: list[str] = Field(default_factory=list)
    birth: BirthDate | None = None
    attributes: list[AttributeCreate] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class ExtractionOut(Schema):
    id: str
    input_text: str
    status: str
    model: str | None
    error: str | None
    proposal: dict[str, Any] | None
    memory_id: str | None
    created_at: datetime


class ApplyResult(Schema):
    memory_id: str | None
    created_people: list[dict[str, str]]
    linked_people: list[dict[str, str]]
    conflicts: int
    created_relationships: int = 0
    details: list[str] = Field(default_factory=list)


class ChatRequest(Schema):
    message: RequiredText
    conversation_id: str | None = Field(None, max_length=32)
    person_id: str | None = Field(None, max_length=32)
    save_mode: Literal["auto", "profile", "memory"] = "profile"


class ConversationCreate(Schema):
    person_id: str | None = Field(None, max_length=32)
    title: str | None = Field(None, max_length=200)


class MessageOut(Schema):
    id: str
    role: str
    content: str
    context: list[dict[str, Any]] | None
    meta: dict[str, Any] | None = None
    created_at: datetime


class ChatSuggestions(Schema):
    suggestions: list[str]


class ConversationOut(Schema):
    id: str
    title: str
    entity_id: str | None
    entity_name: str | None
    created_at: datetime
    updated_at: datetime


class ConversationDetail(ConversationOut):
    messages: list[MessageOut]


class RecommendRequest(Schema):
    person_id: str = Field(min_length=1, max_length=32)
    budget: float | None = Field(None, gt=0, le=1_000_000)
    occasion: str | None = Field(None, max_length=200)
    notes: LongText | None = None


class RecommendationFact(Schema):
    label: str
    text: str


class Recommendation(Schema):
    title: str
    reason: str
    facts: list[RecommendationFact]


class RecommendResponse(Schema):
    person_id: str
    budget: float | None
    suggestions: list[Recommendation]
    message: str | None
    disclaimer: str


class AIStatus(Schema):
    available: bool
    model: str
    model_installed: bool
    models: list[str]
    version: str | None
    error: str | None
    ollama_url: str
    is_local: bool
    boost_url: str | None = None
    boost_model: str | None = None
    boost_enabled: bool = True
    boost_available: bool | None = None
    boost_model_installed: bool | None = None
    boost_models: list[str] = []
    boost_error: str | None = None
    # Quem atende agora: "boost", "normal" ou None (nenhuma IA pronta).
    active: str | None = None
    # Alguma IA está pronta para responder (a normal ou o Boost ligado).
    ready: bool = False
