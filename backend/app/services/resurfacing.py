"""Resurfacing: trazer de volta o que foi registrado e esquecido.

- **Neste dia**: memórias e entradas do diário da mesma data (dia e mês) em anos anteriores.
- **Relembre**: uma nota antiga por dia, escolhida de forma determinística pela data —
  a mesma o dia inteiro, em qualquer dispositivo — com as fixadas aparecendo mais vezes.
"""

from __future__ import annotations

import calendar
from datetime import date, timedelta

from sqlalchemy import extract, func, or_, select
from sqlalchemy.orm import Session

from app.models import JournalEntry, Memory, MemoryEntity, Note, Person
from app.services.text import clip

# Nota precisa ter pelo menos esta idade para ser "relembrada".
REDISCOVER_MIN_AGE_DAYS = 30
# Peso das notas fixadas no sorteio diário.
PINNED_WEIGHT = 3


def _snippet(text: str | None, width: int = 160) -> str:
    return clip(" ".join((text or "").split()), width)


def _same_day_filter(column, today: date):
    """Mesmo dia e mês. Em 28/02 de ano não bissexto, inclui também os registros de 29/02."""
    condition = (extract("month", column) == today.month) & (extract("day", column) == today.day)
    if today.month == 2 and today.day == 28 and not calendar.isleap(today.year):
        condition = condition | ((extract("month", column) == 2) & (extract("day", column) == 29))
    return condition


def on_this_day(db: Session, today: date, limit: int = 10) -> list[dict]:
    items: list[dict] = []
    entries = db.scalars(
        select(JournalEntry).where(_same_day_filter(JournalEntry.day, today), JournalEntry.day < today.replace(month=1, day=1))
    )
    for entry in entries:
        if not (entry.content or "").strip():
            continue
        items.append({
            "type": "journal",
            "id": entry.id,
            "title": f"Diário de {entry.day.strftime('%d/%m/%Y')}",
            "snippet": _snippet(entry.content),
            "href": f"/diario?dia={entry.day.isoformat()}",
            "date": entry.day,
            "years_ago": today.year - entry.day.year,
            "people": [],
        })
    day_expr = func.coalesce(Memory.occurred_on, func.date(Memory.created_at))
    memories = db.scalars(
        select(Memory).where(
            or_(
                Memory.occurred_on.is_not(None) & _same_day_filter(Memory.occurred_on, today),
                Memory.occurred_on.is_(None) & _same_day_filter(Memory.created_at, today),
            )
        ).order_by(day_expr.desc()).limit(limit * 3)
    )
    for memory in memories:
        day = memory.occurred_on or memory.created_at.date()
        if day.year >= today.year:
            continue
        people = db.scalars(
            select(Person).join(MemoryEntity, MemoryEntity.entity_id == Person.id).where(MemoryEntity.memory_id == memory.id)
        ).all()
        items.append({
            "type": "memory",
            "id": memory.id,
            "title": ", ".join(p.name for p in people) or "Memória",
            "snippet": _snippet(memory.content),
            "href": f"/memorias?abrir={memory.id}",
            "date": day,
            "years_ago": today.year - day.year,
            "people": [{"id": p.id, "name": p.name} for p in people],
        })
    items.sort(key=lambda item: (item["years_ago"], item["type"] != "journal"))
    return items[:limit]


def _daily_index(today: date, size: int) -> int:
    # Multiplicar por um primo espalha a sequência: dias vizinhos não repetem a mesma nota.
    return (today.toordinal() * 7919 + 104729) % size


def rediscover(db: Session, today: date) -> dict | None:
    cutoff = today - timedelta(days=REDISCOVER_MIN_AGE_DAYS)
    notes = [
        note
        for note in db.scalars(select(Note).where(Note.archived.is_(False)).order_by(Note.id))
        if note.created_at.date() <= cutoff
    ]
    if not notes:
        return None
    weighted = [n for n in notes for _ in range(PINNED_WEIGHT if n.pinned else 1)]
    note = weighted[_daily_index(today, len(weighted))]
    return {
        "id": note.id,
        "title": note.name,
        "kind": note.kind,
        "snippet": _snippet(note.body, 220),
        "href": f"/notas/{note.id}",
        "pinned": note.pinned,
        "created_at": note.created_at,
        "age_days": (today - note.created_at.date()).days,
    }
