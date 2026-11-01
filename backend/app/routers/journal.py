"""Diário (uma entrada por dia) e perfil "Eu"."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_auth
from app.models import JournalEntry
from app.schemas.brain import EntityRefOut, JournalOut, JournalPage, JournalPrompt, JournalStats, JournalUpsert
from app.schemas.common import OkResponse
from app.services.ai_settings import get_ai_settings
from app.services.journal import ai_prompt, curated_prompt, delete_entry, get_entry, journal_stats, upsert_entry
from app.services.links import entity_ref, link_targets, linked_entities
from app.services.ollama import AIError
from app.services.self_profile import SelfProfile, get_self_profile, save_self_profile
from app.services.text import normalize

router = APIRouter(prefix="/api", tags=["diário e eu"], dependencies=[Depends(require_auth)])


def journal_out(db: Session, entry: JournalEntry) -> JournalOut:
    targets, missing = link_targets(db, entry.content)
    return JournalOut(
        id=entry.id,
        day=entry.day,
        content=entry.content,
        mood=entry.mood,
        energy=entry.energy,
        prompt=entry.prompt,
        tags=entry.tags or [],
        links=[EntityRefOut(**entity_ref(e)) for e in linked_entities(db, "journal", entry.id)],
        link_targets={k: EntityRefOut(**v) for k, v in targets.items()},
        missing_links=missing,
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


@router.get("/journal", response_model=JournalPage)
def list_entries(
    q: str | None = Query(None, max_length=200),
    start: date | None = Query(None, alias="from"),
    end: date | None = Query(None, alias="to"),
    limit: int = Query(30, ge=1, le=366),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
) -> JournalPage:
    stmt = select(JournalEntry)
    if q and (term := normalize(q)):
        for word in term.split():
            stmt = stmt.where(JournalEntry.search_text.contains(word))
    if start:
        stmt = stmt.where(JournalEntry.day >= start)
    if end:
        stmt = stmt.where(JournalEntry.day <= end)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    entries = db.scalars(stmt.order_by(JournalEntry.day.desc()).limit(limit).offset(offset)).all()
    return JournalPage(items=[journal_out(db, e) for e in entries], total=total)


@router.get("/journal/stats", response_model=JournalStats)
def stats(days: int = Query(30, ge=7, le=366), db: Session = Depends(get_db)) -> JournalStats:
    return JournalStats(**journal_stats(db, date.today(), days))


@router.get("/journal/prompt", response_model=JournalPrompt)
def daily_prompt(day: date | None = None) -> JournalPrompt:
    return JournalPrompt(prompt=curated_prompt(day or date.today()), source="curated")


@router.post("/journal/prompt/ai", response_model=JournalPrompt)
async def ai_daily_prompt(db: Session = Depends(get_db)) -> JournalPrompt:
    """Pergunta de reflexão formulada pela IA local a partir do perfil, metas e entradas recentes."""
    try:
        question = await ai_prompt(db, get_ai_settings(db), date.today())
    except AIError as exc:
        raise HTTPException(exc.status_code, {"code": exc.code, "message": str(exc)}) from exc
    return JournalPrompt(prompt=question, source="ai")


@router.get("/journal/{day}", response_model=JournalOut)
def read_entry(day: date, db: Session = Depends(get_db)) -> JournalOut:
    entry = get_entry(db, day)
    if entry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nenhuma entrada neste dia.")
    return journal_out(db, entry)


@router.put("/journal/{day}", response_model=JournalOut)
def save_entry(day: date, body: JournalUpsert, db: Session = Depends(get_db)) -> JournalOut:
    if day > date.today():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Não dá para escrever no diário de um dia que ainda não chegou.")
    data = body.model_dump()
    if not data["content"].strip() and data["mood"] is None and data["energy"] is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Escreva algo ou registre humor/energia.")
    entry, _ = upsert_entry(db, day, data)
    db.commit()
    db.refresh(entry)
    return journal_out(db, entry)


@router.delete("/journal/{day}", response_model=OkResponse)
def remove_entry(day: date, db: Session = Depends(get_db)) -> OkResponse:
    entry = get_entry(db, day)
    if entry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nenhuma entrada neste dia.")
    delete_entry(db, entry)
    db.commit()
    return OkResponse()


# ----------------------------------------------------------------------- eu
@router.get("/self", response_model=SelfProfile)
def read_self(db: Session = Depends(get_db)) -> SelfProfile:
    return get_self_profile(db)


@router.put("/self", response_model=SelfProfile)
def update_self(body: SelfProfile, db: Session = Depends(get_db)) -> SelfProfile:
    return save_self_profile(db, body)
