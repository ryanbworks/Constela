"""Caixa de entrada: capturas rápidas, compartilhamentos do celular e organização."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import AfterValidator, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_auth
from app.models import InboxItem
from app.schemas.common import OkResponse, Schema, TagList, _clean_text
from app.services.ai_settings import get_ai_settings
from app.services.inbox import InboxError, available_types, convert, mark_processed, split_shared, suggest
from app.services.ollama import AIError

router = APIRouter(prefix="/api/inbox", tags=["caixa de entrada"], dependencies=[Depends(require_auth)])

Text = Annotated[str, Field(max_length=20000), AfterValidator(_clean_text)]
Short = Annotated[str, Field(max_length=300), AfterValidator(_clean_text)]
Url = Annotated[str, Field(max_length=500), AfterValidator(_clean_text)]


class InboxCreate(Schema):
    content: Text = ""
    title: Short | None = None
    url: Url | None = None
    source: Literal["manual", "share"] = "manual"

    @model_validator(mode="after")
    def _not_empty(self) -> "InboxCreate":
        if not (self.content or self.title or self.url):
            raise ValueError("Escreva algo ou informe um link.")
        return self


class InboxOut(Schema):
    id: str
    content: str
    title: str | None
    url: str | None
    source: str
    status: str
    suggestion: dict[str, Any] | None
    processed_type: str | None
    processed_id: str | None
    created_at: datetime
    processed_at: datetime | None


class InboxConvert(Schema):
    type: str = Field(max_length=16)
    title: Short | None = None
    tags: TagList = Field(default_factory=list)


class InboxProcessed(Schema):
    type: Literal["memory", "note", "journal", "task", "other"] = "memory"
    ref_id: str | None = Field(None, max_length=32)


def _get(db: Session, item_id: str) -> InboxItem:
    item = db.get(InboxItem, item_id)
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Item não encontrado na caixa de entrada.")
    return item


@router.get("", response_model=list[InboxOut])
def list_items(
    status_filter: str = Query("open", alias="status", pattern="^(open|processed)$"),
    limit: int = Query(100, ge=1, le=300),
    db: Session = Depends(get_db),
) -> list[InboxOut]:
    order = InboxItem.created_at.desc() if status_filter == "open" else InboxItem.processed_at.desc()
    items = db.scalars(select(InboxItem).where(InboxItem.status == status_filter).order_by(order).limit(limit))
    return [InboxOut.model_validate(i) for i in items]


@router.get("/count")
def count_open(db: Session = Depends(get_db)) -> dict:
    return {"open": db.scalar(select(func.count()).select_from(InboxItem).where(InboxItem.status == "open")) or 0}


@router.get("/types")
def types() -> dict:
    """Destinos disponíveis (dependem dos módulos ativos)."""
    return {"types": available_types()}


@router.post("", response_model=InboxOut, status_code=201)
def add_item(body: InboxCreate, db: Session = Depends(get_db)) -> InboxOut:
    content, title, url = (body.content, body.title, body.url)
    if body.source == "share":
        content, title, url = split_shared(body.title, body.content, body.url)
    item = InboxItem(content=content, title=title, url=url, source=body.source)
    db.add(item)
    db.commit()
    return InboxOut.model_validate(item)


@router.post("/{item_id}/suggest", response_model=InboxOut)
async def suggest_destination(item_id: str, db: Session = Depends(get_db)) -> InboxOut:
    item = _get(db, item_id)
    try:
        await suggest(db, get_ai_settings(db), item)
    except AIError as exc:
        raise HTTPException(exc.status_code, {"code": exc.code, "message": str(exc)}) from exc
    db.commit()
    return InboxOut.model_validate(item)


@router.post("/{item_id}/convert", response_model=InboxOut)
def convert_item(item_id: str, body: InboxConvert, db: Session = Depends(get_db)) -> InboxOut:
    item = _get(db, item_id)
    try:
        convert(db, item, body.type, body.model_dump(exclude={"type"}))
    except InboxError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT if "já foi" in str(exc) else status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
    db.commit()
    return InboxOut.model_validate(item)


@router.post("/{item_id}/processed", response_model=InboxOut)
def mark_item_processed(item_id: str, body: InboxProcessed, db: Session = Depends(get_db)) -> InboxOut:
    """Marca como organizado um item tratado em outro fluxo (ex.: "Registrar memória" com a IA)."""
    item = _get(db, item_id)
    if item.status != "open":
        raise HTTPException(status.HTTP_409_CONFLICT, "Este item já foi organizado.")
    mark_processed(item, body.type, body.ref_id)
    db.commit()
    return InboxOut.model_validate(item)


@router.post("/{item_id}/reopen", response_model=InboxOut)
def reopen_item(item_id: str, db: Session = Depends(get_db)) -> InboxOut:
    item = _get(db, item_id)
    item.status, item.processed_type, item.processed_id, item.processed_at = "open", None, None, None
    db.commit()
    return InboxOut.model_validate(item)


@router.delete("/{item_id}", response_model=OkResponse)
def discard_item(item_id: str, db: Session = Depends(get_db)) -> OkResponse:
    """Descartar apaga o item de vez (o que já virou nota ou memória continua lá)."""
    db.delete(_get(db, item_id))
    db.commit()
    return OkResponse()
