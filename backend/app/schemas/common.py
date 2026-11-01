"""Tipos e validadores compartilhados pelos esquemas."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

AttributeKind = Literal["interest", "like", "dislike", "preference", "trait", "skill", "care", "other"]
FactStatus = Literal["confirmed", "interpretation", "suggestion"]
RelationshipType = Literal["friendship", "family", "work", "romantic", "acquaintance", "other"]
MemoryKind = Literal["note", "event", "fact"]
GiftDirection = Literal["given", "received"]


def _clean_text(value: str) -> str:
    # Remove caracteres de controle (exceto quebras de linha e tabulação).
    return "".join(ch for ch in value if ch in "\n\t" or ord(ch) >= 32).strip()


def _non_empty(value: str) -> str:
    if not value:
        raise ValueError("Campo obrigatório")
    return value


def _clean_list(values: list[str]) -> list[str]:
    seen: dict[str, str] = {}
    for item in values:
        item = _clean_text(item)
        if item and item.lower() not in seen:
            seen[item.lower()] = item
    return list(seen.values())


CleanStr = Annotated[str, AfterValidator(_clean_text)]
ShortText = Annotated[str, Field(max_length=200), AfterValidator(_clean_text)]
LongText = Annotated[str, Field(max_length=20000), AfterValidator(_clean_text)]
Name = Annotated[str, Field(min_length=1, max_length=200), AfterValidator(_clean_text), AfterValidator(_non_empty)]
RequiredText = Annotated[str, Field(min_length=1, max_length=20000), AfterValidator(_clean_text), AfterValidator(_non_empty)]
TagList = Annotated[list[Annotated[str, Field(max_length=80)]], Field(max_length=30), AfterValidator(_clean_list)]


class Schema(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")


class OkResponse(BaseModel):
    ok: bool = True
