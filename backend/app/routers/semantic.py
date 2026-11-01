"""Busca semântica: status do índice, reindexação, busca por significado e itens relacionados."""

from __future__ import annotations

import asyncio
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_auth
from app.schemas.common import Schema
from app.services import semantic
from app.services.ai_settings import get_ai_settings
from app.services.ollama import get_client

router = APIRouter(prefix="/api/semantic", tags=["busca semântica"], dependencies=[Depends(require_auth)])

# Mantém referência às tarefas em segundo plano (evita coleta prematura).
_tasks: set[asyncio.Task] = set()


class TypeCoverage(Schema):
    label: str
    indexed: int
    total: int


class SemanticStatus(Schema):
    enabled: bool
    model: str
    model_installed: bool
    indexed: int
    total: int
    by_type: dict[str, TypeCoverage]
    running: bool
    last_run: datetime | None
    last_error: str | None


class RelatedItem(Schema):
    type: str
    type_label: str
    id: str
    score: float
    title: str
    snippet: str
    href: str
    date: str | None = None


async def _status(db: Session) -> SemanticStatus:
    settings = get_ai_settings(db)
    installed = await get_client(settings).installed_models()
    return SemanticStatus(
        **semantic.index_status(db, settings),
        model_installed=semantic.model_installed(settings.embed_model, installed),
    )


@router.get("/status", response_model=SemanticStatus)
async def read_status(db: Session = Depends(get_db)) -> SemanticStatus:
    return await _status(db)


@router.post("/reindex", response_model=SemanticStatus)
async def reindex(
    wait: bool = False,
    rebuild: bool = Query(False, description="Apaga todos os vetores e gera de novo (ex.: após trocar de modelo)."),
    db: Session = Depends(get_db),
) -> SemanticStatus:
    settings = get_ai_settings(db)
    if not settings.semantic_enabled:
        raise HTTPException(status.HTTP_409_CONFLICT, "A busca por significado está desativada nas configurações.")
    if wait:
        await semantic.reindex(settings, rebuild=rebuild)
    else:
        task = asyncio.create_task(semantic.reindex(settings, rebuild=rebuild))
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)
        await asyncio.sleep(0)
    return await _status(db)


@router.get("/search", response_model=list[RelatedItem])
async def search(
    q: str = Query(..., min_length=2, max_length=500),
    types: str | None = Query(None, description="Tipos separados por vírgula: memory,person,note..."),
    limit: int = Query(8, ge=1, le=30),
    db: Session = Depends(get_db),
) -> list[RelatedItem]:
    wanted = [t for t in (types or "").split(",") if t] or None
    hits = await semantic.search(db, get_ai_settings(db), q, types=wanted, limit=limit)
    return [RelatedItem(**item) for item in semantic.describe_hits(db, hits)]


@router.get("/related", response_model=list[RelatedItem])
def related(
    type: str = Query(..., max_length=16),
    id: str = Query(..., max_length=32),
    limit: int = Query(5, ge=1, le=20),
    db: Session = Depends(get_db),
) -> list[RelatedItem]:
    if type not in semantic.SOURCES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tipo de item desconhecido.")
    hits = semantic.related(db, get_ai_settings(db), type, id, limit=limit)
    return [RelatedItem(**item) for item in semantic.describe_hits(db, hits)]
