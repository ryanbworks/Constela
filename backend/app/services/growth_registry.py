"""Integra projetos, metas e hábitos à busca semântica, aos backlinks, ao chat e ao diário."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Goal, Habit, Project, Task
from app.services.ai_context import _Builder, register_context_provider, register_fact_renderer
from app.services.growth import habit_summary
from app.services.journal import register_prompt_context
from app.services.links import SourceInfo, register_backlink_source
from app.services.semantic import Described, register_source
from app.services.text import clip, normalize

PROJECT_STATUS = {"active": "ativo", "paused": "pausado", "done": "concluído", "archived": "arquivado"}
GOAL_STATUS = {"active": "ativa", "paused": "pausada", "achieved": "alcançada", "abandoned": "abandonada"}


def _br(day: date | None) -> str:
    return day.strftime("%d/%m/%Y") if day else ""


# ------------------------------------------------------------------ projetos
def project_text(project: Project) -> str:
    kind = "Área" if project.kind == "area" else "Projeto"
    area = f" Área da vida: {project.life_area}." if project.life_area else ""
    return f"{kind}: {project.name}.{area} {project.description or ''}"


def _project_texts(db: Session) -> Iterator[tuple[str, str]]:
    for project in db.scalars(select(Project)):
        yield project.id, project_text(project)


def _describe_project(_db: Session, project: Project) -> Described:
    kind = "Área" if project.kind == "area" else "Projeto"
    return Described(title=project.name, snippet=f"{kind} · {PROJECT_STATUS.get(project.status, project.status)}", href=f"/projetos/{project.id}")


def _project_backlink(db: Session, project_id: str) -> SourceInfo | None:
    project = db.get(Project, project_id)
    if project is None:
        return None
    return SourceInfo(title=project.name, text=project.description or "", href=f"/projetos/{project.id}")


def render_project(builder: _Builder, db: Session, project_id: str) -> None:
    project = db.get(Project, project_id)
    if project is None:
        return
    open_tasks = db.scalars(select(Task).where(Task.project_id == project.id, Task.done.is_(False)).limit(5)).all()
    kind = "Área" if project.kind == "area" else "Projeto"
    parts = [f"{kind} “{project.name}” ({PROJECT_STATUS.get(project.status, project.status)})"]
    if project.due_on:
        parts.append(f"prazo {_br(project.due_on)}")
    if project.description:
        parts.append(clip(" ".join(project.description.split()), 300))
    if open_tasks:
        parts.append("tarefas abertas: " + "; ".join(t.title for t in open_tasks))
    builder.add(f"project:{project.id}", " — ".join(parts))


# --------------------------------------------------------------------- metas
def goal_text(goal: Goal) -> str:
    why = f" Motivo: {goal.why}." if goal.why else ""
    area = f" Área da vida: {goal.life_area}." if goal.life_area else ""
    return f"Meta: {goal.name}.{area}{why} {goal.description or ''}"


def _goal_texts(db: Session) -> Iterator[tuple[str, str]]:
    for goal in db.scalars(select(Goal)):
        yield goal.id, goal_text(goal)


def _describe_goal(_db: Session, goal: Goal) -> Described:
    return Described(title=goal.name, snippet=f"Meta · {goal.progress}% · {GOAL_STATUS.get(goal.status, goal.status)}", href=f"/metas?abrir={goal.id}")


def _goal_backlink(db: Session, goal_id: str) -> SourceInfo | None:
    goal = db.get(Goal, goal_id)
    if goal is None:
        return None
    return SourceInfo(title=goal.name, text=f"{goal.description or ''}\n{goal.why or ''}".strip(), href=f"/metas?abrir={goal.id}")


def render_goal(builder: _Builder, db: Session, goal_id: str) -> None:
    goal = db.get(Goal, goal_id)
    if goal is None:
        return
    parts = [f"Meta do usuário “{goal.name}” ({GOAL_STATUS.get(goal.status, goal.status)}, progresso {goal.progress}%)"]
    if goal.target_date:
        parts.append(f"prazo {_br(goal.target_date)}")
    if goal.why:
        parts.append(f"motivo: {clip(goal.why, 200)}")
    if goal.description:
        parts.append(clip(" ".join(goal.description.split()), 200))
    builder.add(f"goal:{goal.id}", " — ".join(parts))


def render_habit(builder: _Builder, habit: Habit, today: date) -> None:
    summary = habit_summary(habit, today)
    if habit.kind == "avoid":
        slips = [c for c in habit.checks if c.note][-3:]
        motives = f"; últimos motivos de recaída: {'; '.join(clip(c.note, 80) for c in slips)}" if slips else ""
        last = f", última recaída em {_br(summary['last_slip'])}" if summary["last_slip"] else ""
        builder.add(f"habit:{habit.id}", f"Hábito de evitar “{habit.name}”: {summary['streak']} dia(s) sem{last}{motives}")
        return
    period = "hoje" if habit.cadence == "daily" else "nesta semana"
    cadence = "diário" if habit.cadence == "daily" else f"{habit.target}x por semana"
    builder.add(
        f"habit:{habit.id}",
        f"Hábito “{habit.name}” ({cadence}): sequência atual {summary['streak']}, "
        f"{summary['period_done']}/{summary['period_target']} {period}, "
        f"{round(summary['completion_rate'] * 100)}% de cumprimento recente",
    )


GROWTH_HINTS = ("meta", "objetivo", "habito", "projeto", "tarefa", "progresso", "rotina", "fazer hoje", "pendente")


def growth_provider(builder: _Builder, db: Session, question: str, _words: list[str]) -> None:
    normalized = normalize(question)
    if not any(hint in normalized for hint in GROWTH_HINTS):
        return
    today = date.today()
    for goal in db.scalars(select(Goal).where(Goal.status == "active").order_by(Goal.created_at).limit(8)):
        render_goal(builder, db, goal.id)
    for habit in db.scalars(select(Habit).where(Habit.active.is_(True)).order_by(Habit.created_at).limit(8)):
        render_habit(builder, habit, today)
    if any(h in normalized for h in ("projeto", "tarefa", "pendente", "fazer hoje")):
        for project in db.scalars(select(Project).where(Project.status == "active").limit(6)):
            render_project(builder, db, project.id)
        loose = db.scalars(select(Task).where(Task.project_id.is_(None), Task.done.is_(False)).limit(8)).all()
        if loose:
            builder.add("tasks:loose", "Tarefas soltas abertas: " + "; ".join(t.title for t in loose))


def prompt_goals(db: Session) -> list[str]:
    lines = [
        f"Meta ativa: {g.name} ({g.progress}%)" + (f" — motivo: {clip(g.why, 120)}" if g.why else "")
        for g in db.scalars(select(Goal).where(Goal.status == "active").limit(5))
    ]
    today = date.today()
    for habit in db.scalars(select(Habit).where(Habit.active.is_(True)).limit(5)):
        summary = habit_summary(habit, today)
        lines.append(f"Hábito: {habit.name} (sequência {summary['streak']})")
    return lines


register_source("project", "Projeto", Project, _project_texts, _describe_project)
register_source("goal", "Meta", Goal, _goal_texts, _describe_goal)
register_backlink_source("project", "Projeto", _project_backlink)
register_backlink_source("goal", "Meta", _goal_backlink)
register_fact_renderer("project", render_project)
register_fact_renderer("goal", render_goal)
register_context_provider(growth_provider)
register_prompt_context(prompt_goals)
