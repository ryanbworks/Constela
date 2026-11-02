"""Regras de projetos, tarefas, metas, hábitos e frequência de contato.

Tudo que é cálculo (sequências, progresso da semana, atraso de contato) fica aqui,
no servidor, e é testado — nunca é pedido ao modelo de linguagem.
"""

from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.database import utcnow
from app.models import Goal, Habit, HabitCheck, Link, Memory, MemoryEntity, Person, Project, Task
from app.services.inbox import first_line_title, register_converter
from app.services.links import clear_links, sync_links
from app.services.text import clip, normalize


# ----------------------------------------------------------- projetos e metas
def refresh_project(db: Session, project: Project) -> None:
    project.search_text = normalize(" ".join([project.name, project.description or "", project.life_area or ""]))
    db.flush()
    sync_links(db, "project", project.id, project.description)


def refresh_goal(db: Session, goal: Goal) -> None:
    goal.search_text = normalize(" ".join([goal.name, goal.description or "", goal.why or "", goal.life_area or ""]))
    db.flush()
    sync_links(db, "goal", goal.id, f"{goal.description or ''}\n{goal.why or ''}")


def set_project_status(project: Project, status: str) -> None:
    if status == "done" and project.status != "done":
        project.completed_at = utcnow()
    elif status != "done":
        project.completed_at = None
    project.status = status


def set_goal_status(goal: Goal, status: str) -> None:
    if status == "achieved" and goal.status != "achieved":
        goal.achieved_at = utcnow()
        goal.progress = 100
    elif status != "achieved":
        goal.achieved_at = None
    goal.status = status


def delete_entity_with_links(db: Session, entity: Project | Goal, source_type: str) -> None:
    clear_links(db, source_type, entity.id)
    db.execute(delete(Link).where(Link.target_id == entity.id))
    db.delete(entity)


def project_task_counts(db: Session, ids: list[str]) -> dict[str, tuple[int, int]]:
    """Projeto → (tarefas abertas, tarefas concluídas)."""
    if not ids:
        return {}
    rows = db.execute(
        select(Task.project_id, Task.done, func.count()).where(Task.project_id.in_(ids)).group_by(Task.project_id, Task.done)
    ).all()
    counts: dict[str, list[int]] = {}
    for project_id, done, count in rows:
        counts.setdefault(project_id, [0, 0])[1 if done else 0] += count
    return {k: (v[0], v[1]) for k, v in counts.items()}


def set_task_done(task: Task, done: bool) -> None:
    if done and not task.done:
        task.done_at = utcnow()
    elif not done:
        task.done_at = None
    task.done = done


# --------------------------------------------------------------------- hábitos
def week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def habit_streak(habit: Habit, checked: set[date], today: date) -> int:
    """Sequência atual.

    Diário: dias seguidos com check-in até hoje (ou até ontem, se hoje ainda não foi feito).
    Semanal: semanas seguidas (segunda a domingo) que bateram a meta; a semana atual só
    entra na conta quando já bateu a meta.
    """
    if habit.cadence == "daily":
        cursor = today if today in checked else today - timedelta(days=1)
        count = 0
        while cursor in checked:
            count += 1
            cursor -= timedelta(days=1)
        return count
    per_week: dict[date, int] = {}
    for day in checked:
        per_week[week_start(day)] = per_week.get(week_start(day), 0) + 1
    cursor = week_start(today)
    if per_week.get(cursor, 0) < habit.target:
        cursor -= timedelta(days=7)
    count = 0
    while per_week.get(cursor, 0) >= habit.target:
        count += 1
        cursor -= timedelta(days=7)
    return count


def avoid_summary(habit: Habit, today: date, days: int = 14) -> dict:
    """Hábito de evitar: cada check-in é uma recaída. A sequência são os dias desde a última
    (ou desde que o hábito foi criado). "Feito hoje" é "sem recaída hoje"."""
    slips = {c.day for c in habit.checks}
    start = habit.created_at.astimezone().date()
    past = [d for d in slips if d <= today]
    last = max(past) if past else None
    streak = (today - last).days if last else (today - start).days
    window = [today - timedelta(days=i) for i in range(29, -1, -1) if today - timedelta(days=i) >= start]
    clean = sum(1 for d in window if d not in slips)
    recent = [today - timedelta(days=i) for i in range(days - 1, -1, -1)]
    return {
        "streak": max(streak, 0),
        "done_today": today not in slips,
        "period_done": 0 if today in slips else 1,
        "period_target": 1,
        "completion_rate": round(clean / len(window), 2) if window else 1.0,
        # Para evitar, "done" é um dia limpo; dias antes de criar o hábito não contam como limpos.
        "recent": [{"day": d, "done": d >= start and d not in slips} for d in recent],
        "total_checks": len(slips),
        "last_slip": last,
    }


def habit_summary(habit: Habit, today: date, days: int = 14) -> dict:
    if habit.kind == "avoid":
        return avoid_summary(habit, today, days)
    checked = {c.day for c in habit.checks}
    if habit.cadence == "daily":
        period_done = 1 if today in checked else 0
        target = 1
        window = [today - timedelta(days=i) for i in range(29, -1, -1)]
        rate = sum(1 for d in window if d in checked) / len(window)
    else:
        start = week_start(today)
        period_done = sum(1 for d in checked if start <= d <= today)
        target = habit.target
        weeks = [start - timedelta(days=7 * i) for i in range(1, 5)]
        rate = sum(1 for w in weeks if sum(1 for d in checked if w <= d < w + timedelta(days=7)) >= target) / len(weeks)
    recent = [today - timedelta(days=i) for i in range(days - 1, -1, -1)]
    return {
        "streak": habit_streak(habit, checked, today),
        "done_today": today in checked,
        "period_done": period_done,
        "period_target": target,
        "completion_rate": round(rate, 2),
        "recent": [{"day": d, "done": d in checked} for d in recent],
        "total_checks": len(checked),
        "last_slip": None,
    }


def toggle_check(db: Session, habit: Habit, day: date, done: bool | None = None, note: str | None = None) -> bool:
    """Marca ou desmarca o hábito no dia. Retorna o estado final."""
    existing = db.scalar(select(HabitCheck).where(HabitCheck.habit_id == habit.id, HabitCheck.day == day))
    wanted = (existing is None) if done is None else done
    if wanted and existing is None:
        habit.checks.append(HabitCheck(day=day, note=note))
    elif wanted and existing is not None and note is not None:
        existing.note = note
    elif not wanted and existing is not None:
        habit.checks.remove(existing)
        db.delete(existing)
    db.flush()
    return wanted


def record_slip(db: Session, habit: Habit, day: date, note: str = "") -> HabitCheck:
    """Registra uma recaída. No mesmo dia, junta os motivos em vez de duplicar."""
    if day > date.today():
        raise ValueError("Não dá para registrar um dia que ainda não chegou.")
    check = db.scalar(select(HabitCheck).where(HabitCheck.habit_id == habit.id, HabitCheck.day == day))
    note = (note or "").strip()
    if check is None:
        check = HabitCheck(day=day, note=note[:300] or None)
        habit.checks.append(check)
    elif note:
        check.note = f"{check.note} · {note}"[:300] if check.note else note[:300]
    db.flush()
    return check


# ----------------------------------------------------------------- contatos
def last_memory_day(db: Session, person_id: str) -> date | None:
    """Data da memória mais recente com a pessoa (acontecimento ou, sem data, o registro)."""
    memories = db.scalars(
        select(Memory).join(MemoryEntity).where(MemoryEntity.entity_id == person_id)
        .order_by(func.coalesce(Memory.occurred_on, func.date(Memory.created_at)).desc()).limit(1)
    ).all()
    if not memories:
        return None
    memory = memories[0]
    return memory.occurred_on or memory.created_at.date()


def contact_info(db: Session, person: Person, today: date | None = None) -> dict:
    today = today or date.today()
    candidates = [d for d in (person.last_contact_on, last_memory_day(db, person.id)) if d and d <= today]
    last = max(candidates) if candidates else None
    days_since = (today - last).days if last else None
    overdue = None
    if person.contact_every_days:
        overdue = (days_since - person.contact_every_days) if days_since is not None else person.contact_every_days
    return {
        "contact_every_days": person.contact_every_days,
        "last_contact": last,
        "days_since_contact": days_since,
        # Positivo = dias de atraso; sem nenhum contato registrado conta como atrasado.
        "contact_overdue_days": overdue if overdue is None or overdue > 0 else None,
    }


def reconnect_list(db: Session, today: date | None = None, limit: int = 20) -> list[tuple[Person, dict]]:
    today = today or date.today()
    items = []
    for person in db.scalars(select(Person).where(Person.contact_every_days.is_not(None))):
        info = contact_info(db, person, today)
        if info["contact_overdue_days"]:
            ratio = info["contact_overdue_days"] / max(person.contact_every_days or 1, 1)
            items.append((ratio, person, info))
    items.sort(key=lambda item: item[0], reverse=True)
    return [(person, info) for _, person, info in items[:limit]]


# ------------------------------------------------ caixa de entrada → tarefa
def _inbox_to_task(db: Session, item, options: dict) -> str:
    title = (options.get("title") or "").strip() or item.title or first_line_title(item.content, 200)
    notes = item.content if item.content.strip() != title else ""
    if item.url:
        notes = f"{notes}\n{item.url}".strip()
    task = Task(title=clip(title, 300), notes=notes, source="inbox")
    db.add(task)
    db.flush()
    return task.id


register_converter("task", _inbox_to_task)
