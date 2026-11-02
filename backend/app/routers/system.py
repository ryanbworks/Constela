"""Backups, exportação e dados de demonstração."""

from __future__ import annotations

import json
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.deps import require_auth
from app.models import Attribute, Decision, Gift, Goal, Habit, JournalEntry, Link, Memory, Note, Person, Project, Relationship, Review, StudySession, Subject, Task
from app.schemas.common import OkResponse, Schema
from app.services import backup as backups
from app.services import demo
from app.services.self_profile import get_self_profile
from app.services.serializers import birth

router = APIRouter(prefix="/api", tags=["sistema"], dependencies=[Depends(require_auth)])


class BackupOut(Schema):
    name: str
    size: int
    created_at: datetime
    automatic: bool


class DemoResult(Schema):
    count: int


def _backup_error(exc: backups.BackupError) -> HTTPException:
    return HTTPException(status.HTTP_400_BAD_REQUEST, str(exc))


@router.get("/backups", response_model=list[BackupOut])
def list_backups() -> list[BackupOut]:
    return [BackupOut(**vars(b)) for b in backups.list_backups()]


@router.post("/backups", response_model=BackupOut, status_code=201)
def create_backup() -> BackupOut:
    try:
        return BackupOut(**vars(backups.create_backup()))
    except backups.BackupError as exc:
        raise _backup_error(exc) from exc


@router.get("/backups/{name}/download")
def download_backup(name: str) -> FileResponse:
    try:
        path = backups.backup_path(name)
    except backups.BackupError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc
    return FileResponse(path, media_type="application/zip", filename=name)


@router.delete("/backups/{name}", response_model=OkResponse)
def delete_backup(name: str) -> OkResponse:
    try:
        backups.delete_backup(name)
    except backups.BackupError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc
    return OkResponse()


@router.post("/backups/{name}/restore", response_model=OkResponse)
def restore_backup(name: str, db: Session = Depends(get_db)) -> OkResponse:
    db.close()  # libera a conexão desta requisição antes de substituir o banco
    try:
        backups.restore_backup(backups.backup_path(name))
    except backups.BackupError as exc:
        raise _backup_error(exc) from exc
    return OkResponse()


@router.post("/backups/upload", response_model=BackupOut, status_code=201)
async def upload_backup(file: UploadFile = File(...)) -> BackupOut:
    """Recebe um backup .zip (ex.: vindo de outro computador). Restaure-o depois pela lista."""
    settings = get_settings()
    name = backups.new_name("-enviado")
    target = settings.backups_dir / name
    size = 0
    with open(target, "wb") as out:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > settings.max_backup_bytes:
                out.close()
                target.unlink(missing_ok=True)
                raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Arquivo grande demais.")
            out.write(chunk)
    try:
        backups.validate_zip(target).close()
    except backups.BackupError as exc:
        target.unlink(missing_ok=True)
        raise _backup_error(exc) from exc
    return BackupOut(**vars(backups.backup_info(target)))


@router.get("/export")
def export_json(db: Session = Depends(get_db)) -> Response:
    """Exporta todos os dados em JSON legível (portabilidade)."""
    people = db.scalars(select(Person).order_by(Person.name)).all()
    data = {
        "exported_at": datetime.now().isoformat(),
        "people": [
            {
                "id": p.id,
                "name": p.name,
                "nicknames": p.nicknames,
                "categories": p.categories,
                "occupation": p.occupation,
                "description": p.description,
                "notes": p.notes,
                "birth": birth(p).model_dump() if birth(p) else None,
                "contact_every_days": p.contact_every_days,
                "last_contact_on": p.last_contact_on.isoformat() if p.last_contact_on else None,
                "source": p.source,
            }
            for p in people
        ],
        "attributes": [
            {"person_id": a.entity_id, "kind": a.kind, "value": a.value, "status": a.status, "source": a.source}
            for a in db.scalars(select(Attribute))
        ],
        "relationships": [
            {"source_id": r.source_id, "target_id": r.target_id, "type": r.type, "label": r.label, "status": r.status}
            for r in db.scalars(select(Relationship))
        ],
        "gifts": [
            {
                "person_id": g.person_id,
                "description": g.description,
                "direction": g.direction,
                "occasion": g.occasion,
                "given_on": g.given_on.isoformat() if g.given_on else None,
            }
            for g in db.scalars(select(Gift))
        ],
        "memories": [
            {
                "id": m.id,
                "content": m.content,
                "kind": m.kind,
                "occurred_on": m.occurred_on.isoformat() if m.occurred_on else None,
                "status": m.status,
                "source": m.source,
                "people": [link.entity_id for link in m.links],
                "created_at": m.created_at.isoformat(),
            }
            for m in db.scalars(select(Memory).order_by(Memory.created_at))
        ],
        "notes": [
            {
                "id": n.id,
                "title": n.name,
                "kind": n.kind,
                "body": n.body,
                "tags": n.tags,
                "pinned": n.pinned,
                "archived": n.archived,
                "source_url": n.source_url,
                "created_at": n.created_at.isoformat(),
                "updated_at": n.updated_at.isoformat(),
            }
            for n in db.scalars(select(Note).order_by(Note.created_at))
        ],
        "journal": [
            {
                "day": e.day.isoformat(),
                "content": e.content,
                "mood": e.mood,
                "energy": e.energy,
                "prompt": e.prompt,
                "tags": e.tags,
            }
            for e in db.scalars(select(JournalEntry).order_by(JournalEntry.day))
        ],
        "links": [
            {"source_type": link.source_type, "source_id": link.source_id, "target_id": link.target_id}
            for link in db.scalars(select(Link))
        ],
        "self_profile": get_self_profile(db).model_dump(),
        "projects": [
            {
                "id": p.id, "name": p.name, "kind": p.kind, "status": p.status, "life_area": p.life_area,
                "description": p.description, "due_on": p.due_on.isoformat() if p.due_on else None,
            }
            for p in db.scalars(select(Project).order_by(Project.created_at))
        ],
        "tasks": [
            {
                "title": t.title, "notes": t.notes, "project_id": t.project_id, "done": t.done,
                "due_on": t.due_on.isoformat() if t.due_on else None,
            }
            for t in db.scalars(select(Task).order_by(Task.created_at))
        ],
        "goals": [
            {
                "id": g.id, "name": g.name, "status": g.status, "progress": g.progress, "why": g.why,
                "description": g.description, "life_area": g.life_area, "project_id": g.project_id,
                "target_date": g.target_date.isoformat() if g.target_date else None,
            }
            for g in db.scalars(select(Goal).order_by(Goal.created_at))
        ],
        "habits": [
            {
                "name": h.name, "cadence": h.cadence, "target": h.target, "goal_id": h.goal_id, "active": h.active,
                "checks": [c.day.isoformat() for c in h.checks],
            }
            for h in db.scalars(select(Habit).order_by(Habit.created_at))
        ],
        "subjects": [
            {
                "id": s.id, "name": s.name, "description": s.description, "goal_id": s.goal_id,
                "weekly_target_minutes": s.weekly_target_minutes, "archived": s.archived,
                "exam_date": s.exam_date.isoformat() if s.exam_date else None,
            }
            for s in db.scalars(select(Subject).order_by(Subject.created_at))
        ],
        "study_sessions": [
            {
                "subject_id": x.subject_id, "started_at": x.started_at.isoformat(),
                "ended_at": x.ended_at.isoformat() if x.ended_at else None, "minutes": x.minutes,
                "source": x.source, "focus": x.focus, "notes": x.notes,
            }
            for x in db.scalars(select(StudySession).order_by(StudySession.started_at))
        ],
        "decisions": [
            {
                "title": d.title, "context": d.context, "options": d.options, "choice": d.choice,
                "reasoning": d.reasoning, "expected": d.expected, "decided_on": d.decided_on.isoformat(),
                "review_on": d.review_on.isoformat() if d.review_on else None, "status": d.status,
                "outcome": d.outcome, "outcome_rating": d.outcome_rating, "lesson": d.lesson,
            }
            for d in db.scalars(select(Decision).order_by(Decision.decided_on, Decision.created_at))
        ],
        "reviews": [
            {
                "period": r.period, "start": r.start.isoformat(), "end": r.end.isoformat(),
                "stats": r.stats, "content": r.content, "facts": r.facts, "status": r.status,
            }
            for r in db.scalars(select(Review).order_by(Review.start, Review.period))
        ],
    }
    filename = f"segundo-cerebro-{datetime.now():%Y%m%d}.json"
    return Response(
        json.dumps(data, ensure_ascii=False, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/demo", response_model=DemoResult)
def load_demo(db: Session = Depends(get_db)) -> DemoResult:
    count = demo.load_demo(db)
    if count == 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "Os dados de demonstração já estão carregados.")
    db.commit()
    return DemoResult(count=count)


@router.delete("/demo", response_model=DemoResult)
def clear_demo(db: Session = Depends(get_db)) -> DemoResult:
    count = demo.clear_demo(db)
    db.commit()
    return DemoResult(count=count)
