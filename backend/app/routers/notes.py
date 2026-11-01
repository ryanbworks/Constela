"""Notas do segundo cérebro, autocompletar de ``[[links]]`` e backlinks de qualquer entidade."""

from __future__ import annotations

from collections import Counter

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_auth
from app.models import Entity, Link, Note
from app.schemas.brain import BacklinkOut, EntityRefOut, NoteCreate, NoteDetail, NotePage, NoteSummary, NoteUpdate, TagCount
from app.schemas.common import OkResponse
from app.services.links import backlinks, entity_ref, link_targets, linked_entities, lookup
from app.services.notes import create_note, delete_note, update_note
from app.services.text import clip, normalize

router = APIRouter(prefix="/api", tags=["notas"], dependencies=[Depends(require_auth)])


def get_note(db: Session, note_id: str) -> Note:
    note = db.get(Note, note_id)
    if note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nota não encontrada.")
    return note


def _excerpt(body: str) -> str:
    return clip(" ".join((body or "").split()), 220)


def note_summaries(db: Session, notes: list[Note]) -> list[NoteSummary]:
    ids = [n.id for n in notes]
    counts = dict(
        db.execute(select(Link.target_id, func.count()).where(Link.target_id.in_(ids)).group_by(Link.target_id)).all()
    ) if ids else {}
    return [
        NoteSummary(
            id=n.id,
            title=n.name,
            kind=n.kind,
            tags=n.tags or [],
            pinned=n.pinned,
            archived=n.archived,
            excerpt=_excerpt(n.body),
            source_url=n.source_url,
            source=n.source,
            backlink_count=counts.get(n.id, 0),
            created_at=n.created_at,
            updated_at=n.updated_at,
        )
        for n in notes
    ]


def note_detail(db: Session, note: Note) -> NoteDetail:
    targets, missing = link_targets(db, note.body)
    return NoteDetail(
        **note_summaries(db, [note])[0].model_dump(),
        body=note.body,
        links=[EntityRefOut(**entity_ref(e)) for e in linked_entities(db, "note", note.id)],
        link_targets={k: EntityRefOut(**v) for k, v in targets.items()},
        missing_links=missing,
        backlinks=[BacklinkOut(**b) for b in backlinks(db, note)],
    )


@router.get("/notes", response_model=NotePage)
def list_notes(
    q: str | None = Query(None, max_length=200),
    kind: str | None = Query(None, pattern="^(note|idea|reference|reflection)$"),
    tag: str | None = Query(None, max_length=80),
    pinned: bool | None = None,
    archived: bool = False,
    limit: int = Query(40, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
) -> NotePage:
    stmt = select(Note).where(Note.archived.is_(archived))
    if q and (term := normalize(q)):
        for word in term.split():
            stmt = stmt.where(Note.search_text.contains(word))
    if kind:
        stmt = stmt.where(Note.kind == kind)
    if pinned is not None:
        stmt = stmt.where(Note.pinned.is_(pinned))
    notes = db.scalars(stmt.order_by(Note.pinned.desc(), Note.updated_at.desc())).all()
    if tag:
        wanted = normalize(tag)
        notes = [n for n in notes if any(normalize(t) == wanted for t in n.tags or [])]
    return NotePage(items=note_summaries(db, list(notes[offset : offset + limit])), total=len(notes))


@router.get("/notes/tags", response_model=list[TagCount])
def note_tags(db: Session = Depends(get_db)) -> list[TagCount]:
    counter: Counter[str] = Counter()
    display: dict[str, str] = {}
    for tags in db.scalars(select(Note.tags).where(Note.archived.is_(False))):
        for tag in tags or []:
            key = normalize(tag)
            counter[key] += 1
            display.setdefault(key, tag)
    return [TagCount(tag=display[k], count=c) for k, c in sorted(counter.items(), key=lambda kv: (-kv[1], kv[0]))]


@router.post("/notes", response_model=NoteDetail, status_code=201)
def add_note(body: NoteCreate, db: Session = Depends(get_db)) -> NoteDetail:
    data = body.model_dump()
    note, _ = create_note(db, name=data.pop("title"), **data)
    db.commit()
    return note_detail(db, note)


@router.get("/notes/{note_id}", response_model=NoteDetail)
def read_note(note_id: str, db: Session = Depends(get_db)) -> NoteDetail:
    return note_detail(db, get_note(db, note_id))


@router.patch("/notes/{note_id}", response_model=NoteDetail)
def edit_note(note_id: str, body: NoteUpdate, db: Session = Depends(get_db)) -> NoteDetail:
    note = get_note(db, note_id)
    changes = body.model_dump(exclude_unset=True)
    if "title" in changes:
        title = changes.pop("title")
        if title is not None:
            changes["name"] = title
    for field in ("body", "kind", "tags", "pinned", "archived"):
        if field in changes and changes[field] is None:
            changes.pop(field)
    update_note(db, note, changes)
    db.commit()
    db.refresh(note)
    return note_detail(db, note)


@router.delete("/notes/{note_id}", response_model=OkResponse)
def remove_note(note_id: str, db: Session = Depends(get_db)) -> OkResponse:
    delete_note(db, get_note(db, note_id))
    db.commit()
    return OkResponse()


# ------------------------------------------------------------ links e backlinks
@router.get("/entities/lookup", response_model=list[EntityRefOut])
def lookup_entities(
    q: str = Query("", max_length=200),
    limit: int = Query(8, ge=1, le=30),
    db: Session = Depends(get_db),
) -> list[EntityRefOut]:
    """Autocompletar de ``[[``: pessoas (também por apelido), notas, projetos e metas."""
    return [EntityRefOut(**item) for item in lookup(db, q, limit)]


@router.get("/backlinks/{entity_id}", response_model=list[BacklinkOut])
def entity_backlinks(entity_id: str, db: Session = Depends(get_db)) -> list[BacklinkOut]:
    """Textos que citam esta entidade com ``[[Nome]]`` (notas, diário, decisões...)."""
    entity = db.get(Entity, entity_id)
    if entity is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Item não encontrado.")
    return [BacklinkOut(**b) for b in backlinks(db, entity)]
