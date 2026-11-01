"""Esquemas de pessoas, atributos, presentes e relacionamentos."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import Field, model_validator

from app.schemas.common import (
    AttributeKind,
    FactStatus,
    GiftDirection,
    LongText,
    Name,
    RelationshipType,
    Schema,
    ShortText,
    TagList,
)


class BirthDate(Schema):
    day: int | None = Field(None, ge=1, le=31)
    month: int | None = Field(None, ge=1, le=12)
    year: int | None = Field(None, ge=1850, le=2200)

    @model_validator(mode="after")
    def _valid(self) -> "BirthDate":
        if (self.day is None) != (self.month is None):
            raise ValueError("Informe dia e mês do aniversário juntos (o ano é opcional).")
        if self.day and self.month:
            try:
                date(self.year or 2000, self.month, self.day)
            except ValueError as exc:
                raise ValueError("Data de aniversário inválida.") from exc
        return self


class PersonBase(Schema):
    nicknames: TagList = []
    categories: TagList = []
    description: LongText | None = None
    occupation: ShortText | None = None
    birth: BirthDate | None = None
    notes: LongText | None = None
    is_favorite: bool = False


class PersonCreate(PersonBase):
    name: Name
    # Atributos iniciais opcionais (gostos, interesses...).
    attributes: list["AttributeCreate"] = Field(default_factory=list, max_length=100)


class PersonUpdate(Schema):
    name: Name | None = None
    nicknames: TagList | None = None
    categories: TagList | None = None
    description: LongText | None = None
    occupation: ShortText | None = None
    birth: BirthDate | None = None
    notes: LongText | None = None
    is_favorite: bool | None = None
    attributes: list["AttributeCreate"] | None = Field(None, max_length=100)
    # "Quero falar a cada N dias" (vazio = sem lembrete) e último contato informado.
    contact_every_days: int | None = Field(None, ge=1, le=730)
    last_contact_on: date | None = None


class AttributeCreate(Schema):
    kind: AttributeKind
    value: Name
    status: FactStatus = "confirmed"


class AttributeUpdate(Schema):
    value: Name | None = None
    kind: AttributeKind | None = None
    status: FactStatus | None = None


class AttributeOut(Schema):
    id: str
    kind: str
    value: str
    status: str
    source: str
    memory_id: str | None
    created_at: datetime


class GiftCreate(Schema):
    description: Name
    direction: GiftDirection = "given"
    occasion: ShortText | None = None
    given_on: date | None = None
    price: float | None = Field(None, ge=0, le=10_000_000)
    reaction: LongText | None = None


class GiftUpdate(Schema):
    description: Name | None = None
    direction: GiftDirection | None = None
    occasion: ShortText | None = None
    given_on: date | None = None
    price: float | None = Field(None, ge=0, le=10_000_000)
    reaction: LongText | None = None


class GiftOut(Schema):
    id: str
    person_id: str
    description: str
    direction: str
    occasion: str | None
    given_on: date | None
    price: float | None
    reaction: str | None
    memory_id: str | None
    created_at: datetime


class PersonRef(Schema):
    id: str
    name: str
    photo_url: str | None = None


class RelationshipCreate(Schema):
    source_id: str = Field(min_length=1, max_length=32)
    target_id: str = Field(min_length=1, max_length=32)
    type: RelationshipType = "friendship"
    label: ShortText | None = None
    directed: bool = False
    notes: LongText | None = None
    status: FactStatus = "confirmed"


class RelationshipUpdate(Schema):
    type: RelationshipType | None = None
    label: ShortText | None = None
    directed: bool | None = None
    notes: LongText | None = None
    status: FactStatus | None = None


class RelationshipOut(Schema):
    id: str
    source: PersonRef
    target: PersonRef
    type: str
    label: str | None
    directed: bool
    status: str
    origin: str
    notes: str | None
    created_at: datetime


class PersonConnection(Schema):
    """Relacionamento visto a partir de uma pessoa."""

    id: str
    person: PersonRef
    type: str
    label: str | None
    # outgoing (esta pessoa é a origem), incoming ou mutual
    direction: str
    status: str
    notes: str | None


class PersonSummary(Schema):
    id: str
    name: str
    nicknames: list[str]
    categories: list[str]
    occupation: str | None
    photo_url: str | None
    is_favorite: bool
    birth: BirthDate | None
    next_birthday: date | None
    memory_count: int
    relationship_count: int
    source: str
    created_at: datetime
    updated_at: datetime


class PersonDetail(PersonSummary):
    current_age: int | None = None
    next_birthday_age: int | None = None
    description: str | None
    notes: str | None
    attributes: list[AttributeOut]
    relationships: list[PersonConnection]
    gifts: list[GiftOut]
    open_conflicts: int
    contact_every_days: int | None = None
    last_contact: date | None = None
    days_since_contact: int | None = None
    contact_overdue_days: int | None = None


class CategoryCount(Schema):
    name: str
    count: int


class DuplicateCandidate(Schema):
    id: str
    name: str
    nicknames: list[str]
    photo_url: str | None
    reason: str


PersonCreate.model_rebuild()
