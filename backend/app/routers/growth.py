"""Projetos e áreas, tarefas, metas, hábitos e frequência de contato com pessoas."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_auth
from app.models import Goal, Habit, Person, Project, Task
from app.schemas.brain import BacklinkOut, EntityRefOut
from app.schemas.common import OkResponse
from app.schemas.growth import (
    ContactedIn,
    GoalCreate,
    GoalDetail,
    GoalSummary,
    GoalUpdate,
    HabitCheckIn,
    HabitCreate,
    HabitOut,
    HabitSlipIn,
    HabitUpdate,
    ProjectCreate,
    ProjectDetail,
    ProjectSummary,
    ProjectUpdate,
    ReconnectItem,
    TaskCreate,
    TaskOut,
    TaskUpdate,
)
from app.schemas.people import PersonDetail
from app.services.growth import (
    delete_entity_with_links,
    habit_summary,
    project_task_counts,
    reconnect_list,
    record_slip,
    refresh_goal,
    refresh_project,
    set_goal_status,
    set_project_status,
    set_task_done,
    toggle_check,
)
from app.services.links import backlinks, entity_ref, link_targets
from app.services.serializers import person_detail, person_ref

router = APIRouter(prefix="/api", tags=["metas, hábitos e projetos"], dependencies=[Depends(require_auth)])


def _get(db: Session, model, item_id: str | None, label: str):
    obj = db.get(model, item_id) if item_id else None
    if obj is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{label} não encontrado(a).")
    return obj


def _ref(entity) -> EntityRefOut | None:
    return EntityRefOut(**entity_ref(entity)) if entity is not None else None


def _targets(db: Session, text: str) -> dict[str, EntityRefOut]:
    targets, _ = link_targets(db, text)
    return {k: EntityRefOut(**v) for k, v in targets.items()}


# ------------------------------------------------------------------ projetos
def project_summaries(db: Session, projects: list[Project]) -> list[ProjectSummary]:
    ids = [p.id for p in projects]
    counts = project_task_counts(db, ids)
    goals = dict(db.execute(select(Goal.project_id, func.count()).where(Goal.project_id.in_(ids)).group_by(Goal.project_id)).all()) if ids else {}
    return [
        ProjectSummary(
            id=p.id, name=p.name, kind=p.kind, status=p.status, life_area=p.life_area, due_on=p.due_on,
            open_tasks=counts.get(p.id, (0, 0))[0], done_tasks=counts.get(p.id, (0, 0))[1], goal_count=goals.get(p.id, 0),
            created_at=p.created_at, updated_at=p.updated_at, completed_at=p.completed_at,
        )
        for p in projects
    ]


def task_out(db: Session, task: Task) -> TaskOut:
    project = db.get(Project, task.project_id) if task.project_id else None
    return TaskOut(
        id=task.id, title=task.title, notes=task.notes, project=_ref(project), due_on=task.due_on,
        done=task.done, done_at=task.done_at, source=task.source, created_at=task.created_at,
    )


def project_detail(db: Session, project: Project) -> ProjectDetail:
    tasks = db.scalars(
        select(Task).where(Task.project_id == project.id)
        .order_by(Task.done, case((Task.due_on.is_(None), 1), else_=0), Task.due_on, Task.created_at)
    ).all()
    goals = db.scalars(select(Goal).where(Goal.project_id == project.id).order_by(Goal.created_at)).all()
    return ProjectDetail(
        **project_summaries(db, [project])[0].model_dump(),
        description=project.description,
        link_targets=_targets(db, project.description),
        tasks=[task_out(db, t) for t in tasks],
        goals=goal_summaries(db, list(goals)),
        backlinks=[BacklinkOut(**b) for b in backlinks(db, project)],
    )


@router.get("/projects", response_model=list[ProjectSummary])
def list_projects(
    kind: str | None = Query(None, pattern="^(project|area)$"),
    status_filter: str | None = Query(None, alias="status", pattern="^(active|paused|done|archived|open)$"),
    db: Session = Depends(get_db),
) -> list[ProjectSummary]:
    stmt = select(Project)
    if kind:
        stmt = stmt.where(Project.kind == kind)
    if status_filter == "open":
        stmt = stmt.where(Project.status.in_(("active", "paused")))
    elif status_filter:
        stmt = stmt.where(Project.status == status_filter)
    order = case((Project.status == "active", 0), (Project.status == "paused", 1), (Project.status == "done", 2), else_=3)
    return project_summaries(db, list(db.scalars(stmt.order_by(order, func.lower(Project.name)))))


@router.post("/projects", response_model=ProjectDetail, status_code=201)
def create_project(body: ProjectCreate, db: Session = Depends(get_db)) -> ProjectDetail:
    data = body.model_dump()
    status_value = data.pop("status")
    project = Project(**data)
    set_project_status(project, status_value)
    db.add(project)
    refresh_project(db, project)
    db.commit()
    return project_detail(db, project)


@router.get("/projects/{project_id}", response_model=ProjectDetail)
def read_project(project_id: str, db: Session = Depends(get_db)) -> ProjectDetail:
    return project_detail(db, _get(db, Project, project_id, "Projeto"))


@router.patch("/projects/{project_id}", response_model=ProjectDetail)
def update_project(project_id: str, body: ProjectUpdate, db: Session = Depends(get_db)) -> ProjectDetail:
    project = _get(db, Project, project_id, "Projeto")
    data = body.model_dump(exclude_unset=True)
    if (new_status := data.pop("status", None)) is not None:
        set_project_status(project, new_status)
    for field, value in data.items():
        if field in ("name", "description", "kind") and value is None:
            continue
        setattr(project, field, value)
    refresh_project(db, project)
    db.commit()
    db.refresh(project)
    return project_detail(db, project)


@router.delete("/projects/{project_id}", response_model=OkResponse)
def delete_project(project_id: str, delete_tasks: bool = False, db: Session = Depends(get_db)) -> OkResponse:
    """Exclui o projeto. As tarefas ficam soltas, a menos que ``delete_tasks`` seja verdadeiro."""
    project = _get(db, Project, project_id, "Projeto")
    for task in db.scalars(select(Task).where(Task.project_id == project.id)):
        if delete_tasks:
            db.delete(task)
        else:
            task.project_id = None
    for goal in db.scalars(select(Goal).where(Goal.project_id == project.id)):
        goal.project_id = None
    delete_entity_with_links(db, project, "project")
    db.commit()
    return OkResponse()


# -------------------------------------------------------------------- tarefas
@router.get("/tasks", response_model=list[TaskOut])
def list_tasks(
    project_id: str | None = Query(None, max_length=32),
    loose: bool = Query(False, description="Só tarefas sem projeto."),
    done: bool | None = False,
    due_until: date | None = None,
    limit: int = Query(200, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[TaskOut]:
    stmt = select(Task)
    if project_id:
        stmt = stmt.where(Task.project_id == project_id)
    elif loose:
        stmt = stmt.where(Task.project_id.is_(None))
    if done is not None:
        stmt = stmt.where(Task.done.is_(done))
    if due_until:
        stmt = stmt.where(Task.due_on.is_not(None), Task.due_on <= due_until)
    order = (Task.done_at.desc(),) if done else (case((Task.due_on.is_(None), 1), else_=0), Task.due_on, Task.created_at)
    return [task_out(db, t) for t in db.scalars(stmt.order_by(*order).limit(limit))]


@router.post("/tasks", response_model=TaskOut, status_code=201)
def create_task(body: TaskCreate, db: Session = Depends(get_db)) -> TaskOut:
    if body.project_id:
        _get(db, Project, body.project_id, "Projeto")
    task = Task(**body.model_dump())
    db.add(task)
    db.commit()
    return task_out(db, task)


@router.patch("/tasks/{task_id}", response_model=TaskOut)
def update_task(task_id: str, body: TaskUpdate, db: Session = Depends(get_db)) -> TaskOut:
    task = _get(db, Task, task_id, "Tarefa")
    data = body.model_dump(exclude_unset=True)
    if data.get("project_id"):
        _get(db, Project, data["project_id"], "Projeto")
    if (done := data.pop("done", None)) is not None:
        set_task_done(task, done)
    for field, value in data.items():
        if field in ("title", "notes") and value is None:
            continue
        setattr(task, field, value)
    db.commit()
    return task_out(db, task)


@router.delete("/tasks/{task_id}", response_model=OkResponse)
def delete_task(task_id: str, db: Session = Depends(get_db)) -> OkResponse:
    db.delete(_get(db, Task, task_id, "Tarefa"))
    db.commit()
    return OkResponse()


# ---------------------------------------------------------------------- metas
def goal_summaries(db: Session, goals: list[Goal]) -> list[GoalSummary]:
    ids = [g.id for g in goals]
    habits = dict(db.execute(select(Habit.goal_id, func.count()).where(Habit.goal_id.in_(ids), Habit.active.is_(True)).group_by(Habit.goal_id)).all()) if ids else {}
    return [
        GoalSummary(
            id=g.id, name=g.name, status=g.status, life_area=g.life_area, target_date=g.target_date, progress=g.progress,
            project=_ref(db.get(Project, g.project_id) if g.project_id else None), habit_count=habits.get(g.id, 0),
            created_at=g.created_at, updated_at=g.updated_at, achieved_at=g.achieved_at,
        )
        for g in goals
    ]


def habit_out(db: Session, habit: Habit, today: date | None = None) -> HabitOut:
    goal = db.get(Goal, habit.goal_id) if habit.goal_id else None
    return HabitOut(
        id=habit.id, name=habit.name, description=habit.description, cadence=habit.cadence, target=habit.target,
        goal=_ref(goal), active=habit.active, created_at=habit.created_at, kind=habit.kind,
        **habit_summary(habit, today or date.today()),
    )


def goal_detail(db: Session, goal: Goal) -> GoalDetail:
    habits = db.scalars(select(Habit).where(Habit.goal_id == goal.id).order_by(Habit.active.desc(), Habit.created_at)).all()
    return GoalDetail(
        **goal_summaries(db, [goal])[0].model_dump(),
        description=goal.description,
        why=goal.why,
        link_targets=_targets(db, f"{goal.description}\n{goal.why}"),
        habits=[habit_out(db, h) for h in habits],
        backlinks=[BacklinkOut(**b) for b in backlinks(db, goal)],
    )


@router.get("/goals", response_model=list[GoalSummary])
def list_goals(
    status_filter: str | None = Query(None, alias="status", pattern="^(active|paused|achieved|abandoned|open)$"),
    db: Session = Depends(get_db),
) -> list[GoalSummary]:
    stmt = select(Goal)
    if status_filter == "open":
        stmt = stmt.where(Goal.status.in_(("active", "paused")))
    elif status_filter:
        stmt = stmt.where(Goal.status == status_filter)
    order = case((Goal.status == "active", 0), (Goal.status == "paused", 1), (Goal.status == "achieved", 2), else_=3)
    nulls_last = case((Goal.target_date.is_(None), 1), else_=0)
    return goal_summaries(db, list(db.scalars(stmt.order_by(order, nulls_last, Goal.target_date, Goal.created_at))))


@router.post("/goals", response_model=GoalDetail, status_code=201)
def create_goal(body: GoalCreate, db: Session = Depends(get_db)) -> GoalDetail:
    if body.project_id:
        _get(db, Project, body.project_id, "Projeto")
    data = body.model_dump()
    status_value = data.pop("status")
    goal = Goal(**data)
    set_goal_status(goal, status_value)
    db.add(goal)
    refresh_goal(db, goal)
    db.commit()
    return goal_detail(db, goal)


@router.get("/goals/{goal_id}", response_model=GoalDetail)
def read_goal(goal_id: str, db: Session = Depends(get_db)) -> GoalDetail:
    return goal_detail(db, _get(db, Goal, goal_id, "Meta"))


@router.patch("/goals/{goal_id}", response_model=GoalDetail)
def update_goal(goal_id: str, body: GoalUpdate, db: Session = Depends(get_db)) -> GoalDetail:
    goal = _get(db, Goal, goal_id, "Meta")
    data = body.model_dump(exclude_unset=True)
    if data.get("project_id"):
        _get(db, Project, data["project_id"], "Projeto")
    if (new_status := data.pop("status", None)) is not None:
        set_goal_status(goal, new_status)
    for field, value in data.items():
        if field in ("name", "description", "why", "progress") and value is None:
            continue
        setattr(goal, field, value)
    refresh_goal(db, goal)
    db.commit()
    db.refresh(goal)
    return goal_detail(db, goal)


@router.delete("/goals/{goal_id}", response_model=OkResponse)
def delete_goal(goal_id: str, db: Session = Depends(get_db)) -> OkResponse:
    goal = _get(db, Goal, goal_id, "Meta")
    for habit in db.scalars(select(Habit).where(Habit.goal_id == goal.id)):
        habit.goal_id = None
    delete_entity_with_links(db, goal, "goal")
    db.commit()
    return OkResponse()


# -------------------------------------------------------------------- hábitos
@router.get("/habits", response_model=list[HabitOut])
def list_habits(active: bool | None = True, db: Session = Depends(get_db)) -> list[HabitOut]:
    stmt = select(Habit)
    if active is not None:
        stmt = stmt.where(Habit.active.is_(active))
    today = date.today()
    return [habit_out(db, h, today) for h in db.scalars(stmt.order_by(Habit.created_at))]


@router.post("/habits", response_model=HabitOut, status_code=201)
def create_habit(body: HabitCreate, db: Session = Depends(get_db)) -> HabitOut:
    if body.goal_id:
        _get(db, Goal, body.goal_id, "Meta")
    data = body.model_dump()
    if data["kind"] == "avoid":
        data["cadence"] = "daily"  # evitar é sempre dia a dia
    if data["cadence"] == "daily":
        data["target"] = 1
    habit = Habit(**data)
    db.add(habit)
    db.commit()
    return habit_out(db, habit)


@router.patch("/habits/{habit_id}", response_model=HabitOut)
def update_habit(habit_id: str, body: HabitUpdate, db: Session = Depends(get_db)) -> HabitOut:
    habit = _get(db, Habit, habit_id, "Hábito")
    data = body.model_dump(exclude_unset=True)
    if data.get("goal_id"):
        _get(db, Goal, data["goal_id"], "Meta")
    for field, value in data.items():
        if field in ("name", "description", "cadence", "target", "active") and value is None:
            continue
        setattr(habit, field, value)
    if habit.cadence == "daily":
        habit.target = 1
    db.commit()
    return habit_out(db, habit)


@router.post("/habits/{habit_id}/check", response_model=HabitOut)
def check_habit(habit_id: str, body: HabitCheckIn, db: Session = Depends(get_db)) -> HabitOut:
    habit = _get(db, Habit, habit_id, "Hábito")
    day = body.day or date.today()
    if day > date.today():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Não dá para marcar um dia que ainda não chegou.")
    toggle_check(db, habit, day, body.done, body.note)
    db.commit()
    db.refresh(habit)
    return habit_out(db, habit)


@router.post("/habits/{habit_id}/slip", response_model=HabitOut)
def slip_habit(habit_id: str, body: HabitSlipIn, db: Session = Depends(get_db)) -> HabitOut:
    """Recaída num hábito de evitar. A sequência de dias recomeça."""
    habit = _get(db, Habit, habit_id, "Hábito")
    if habit.kind != "avoid":
        raise HTTPException(status.HTTP_409_CONFLICT, "Recaída só vale para hábitos do tipo Evitar.")
    try:
        record_slip(db, habit, body.day or date.today(), body.note)
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
    db.commit()
    db.refresh(habit)
    return habit_out(db, habit)


@router.delete("/habits/{habit_id}", response_model=OkResponse)
def delete_habit(habit_id: str, db: Session = Depends(get_db)) -> OkResponse:
    db.delete(_get(db, Habit, habit_id, "Hábito"))
    db.commit()
    return OkResponse()


# ------------------------------------------------------------------- contatos
@router.get("/people-reconnect", response_model=list[ReconnectItem])
def people_to_reconnect(limit: int = Query(20, ge=1, le=100), db: Session = Depends(get_db)) -> list[ReconnectItem]:
    """Pessoas com frequência de contato definida e contato atrasado, das mais atrasadas às menos."""
    return [
        ReconnectItem(person=person_ref(person), **info)
        for person, info in reconnect_list(db, limit=limit)
    ]


@router.post("/people/{person_id}/contacted", response_model=PersonDetail)
def mark_contacted(person_id: str, body: ContactedIn, db: Session = Depends(get_db)) -> PersonDetail:
    person = _get(db, Person, person_id, "Pessoa")
    day = body.day or date.today()
    if day > date.today():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A data do contato não pode estar no futuro.")
    if person.last_contact_on is None or day > person.last_contact_on:
        person.last_contact_on = day
    db.commit()
    return person_detail(db, person)

