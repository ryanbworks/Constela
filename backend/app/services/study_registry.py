"""Integra as matérias de estudo à busca semântica, aos backlinks, ao chat e ao diário."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Goal, Subject
from app.services.ai_context import _Builder, register_context_provider, register_fact_renderer
from app.services.journal import register_prompt_context
from app.services.links import SourceInfo, register_backlink_source
from app.services.semantic import Described, register_source
from app.services.study import card_counts, study_streak, weekly_progress
from app.services.text import clip, contains_term, normalize


def _br(day: date | None) -> str:
    return day.strftime("%d/%m/%Y") if day else ""


def subject_text(subject: Subject) -> str:
    return f"Matéria de estudo: {subject.name}. {subject.description or ''}"


def _subject_texts(db: Session) -> Iterator[tuple[str, str]]:
    for subject in db.scalars(select(Subject)):
        yield subject.id, subject_text(subject)


def _describe_subject(_db: Session, subject: Subject) -> Described:
    snippet = f"Matéria · meta de {subject.weekly_target_minutes} min/semana" if subject.weekly_target_minutes else "Matéria de estudo"
    return Described(title=subject.name, snippet=snippet, href=f"/estudos?materia={subject.id}")


def _subject_backlink(db: Session, subject_id: str) -> SourceInfo | None:
    subject = db.get(Subject, subject_id)
    if subject is None:
        return None
    return SourceInfo(title=subject.name, text=subject.description or "", href=f"/estudos?materia={subject.id}")


def _progress_line(name: str, minutes: int, target: int, exam: date | None, last: date | None) -> str:
    parts = [f"Matéria “{name}”: {minutes} min estudados nesta semana"]
    if target:
        parts[0] += f" de uma meta de {target} min"
    if exam:
        parts.append(f"prova em {_br(exam)}")
    parts.append(f"último estudo em {_br(last)}" if last else "nenhum estudo registrado")
    return " — ".join(parts)


def render_subject(builder: _Builder, db: Session, subject_id: str) -> None:
    for item in weekly_progress(db, include_archived=True):
        if item.subject.id == subject_id:
            line = _progress_line(item.subject.name, item.minutes, item.target, item.subject.exam_date, item.last_studied)
            if item.subject.goal_id and (goal := db.get(Goal, item.subject.goal_id)):
                line += f" — ligada à meta {goal.name}"
            if item.subject.description:
                line += f" — {clip(' '.join(item.subject.description.split()), 160)}"
            builder.add(f"subject:{subject_id}", line)
            return


STUDY_HINTS = ("estud", "materia", "prova", "revis", "card", "foco", "timer", "pomodoro")


def study_provider(builder: _Builder, db: Session, question: str, _words: list[str]) -> None:
    normalized = normalize(question)
    progress = weekly_progress(db)
    named = [p for p in progress if contains_term(normalized, p.subject.name)]
    if not named and not any(hint in normalized for hint in STUDY_HINTS):
        return
    for item in named or progress[:8]:
        render_subject(builder, db, item.subject.id)
    if not named:
        total = sum(p.minutes for p in progress)
        builder.add("study:week", f"Estudo nesta semana: {total} min no total; sequência de {study_streak(db)} dia(s) seguidos com estudo")
    counts = card_counts(db)
    due = {p.subject.name: counts.get(p.subject.id, (0, 0))[1] for p in (named or progress)}
    if any(due.values()):
        parts = ", ".join(f"{name} {n}" for name, n in due.items() if n)
        builder.add("study:cards", f"Flashcards para revisar hoje: {sum(due.values())} ({parts})")


def prompt_study(db: Session) -> list[str]:
    lines = []
    for item in weekly_progress(db)[:4]:
        if item.target:
            lines.append(f"Estudo: {item.subject.name} ({item.minutes}/{item.target} min na semana)")
    return lines


register_source("subject", "Matéria", Subject, _subject_texts, _describe_subject)
register_backlink_source("subject", "Matéria", _subject_backlink)
register_fact_renderer("subject", render_subject)
register_context_provider(study_provider)
register_prompt_context(prompt_study)
