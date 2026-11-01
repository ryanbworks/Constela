"""Projetos, tarefas, metas, hábitos (sequências) e frequência de contato."""

from datetime import date, timedelta

from app.models import Habit
from app.services.growth import habit_streak, week_start
from tests.conftest import make_person

TODAY = date.today()


def days_ago(n: int) -> str:
    return (TODAY - timedelta(days=n)).isoformat()


# ------------------------------------------------------------------ projetos
def test_project_with_tasks_and_status(auth_client):
    project = auth_client.post("/api/projects", json={"name": "Reforma da cozinha", "description": "Com [[Pedreiro João]]", "life_area": "Casa"}).json()
    assert project["kind"] == "project" and project["status"] == "active"

    t1 = auth_client.post("/api/tasks", json={"title": "Orçamento", "project_id": project["id"], "due_on": days_ago(-3)}).json()
    auth_client.post("/api/tasks", json={"title": "Comprar piso", "project_id": project["id"]})
    auth_client.patch(f"/api/tasks/{t1['id']}", json={"done": True})

    detail = auth_client.get(f"/api/projects/{project['id']}").json()
    assert (detail["open_tasks"], detail["done_tasks"]) == (1, 1)
    assert [t["title"] for t in detail["tasks"]] == ["Comprar piso", "Orçamento"], "abertas primeiro"
    assert detail["tasks"][1]["done_at"] is not None

    done = auth_client.patch(f"/api/projects/{project['id']}", json={"status": "done"}).json()
    assert done["completed_at"] is not None
    assert auth_client.patch(f"/api/projects/{project['id']}", json={"status": "active"}).json()["completed_at"] is None
    assert auth_client.get("/api/projects", params={"kind": "area"}).json() == []


def test_delete_project_keeps_tasks_loose_by_default(auth_client):
    project = auth_client.post("/api/projects", json={"name": "Viagem"}).json()
    task = auth_client.post("/api/tasks", json={"title": "Passaporte", "project_id": project["id"]}).json()
    assert auth_client.delete(f"/api/projects/{project['id']}").status_code == 200
    loose = auth_client.get("/api/tasks", params={"loose": True}).json()
    assert [t["id"] for t in loose] == [task["id"]]
    assert loose[0]["project"] is None


def test_task_filters_and_validation(auth_client):
    assert auth_client.post("/api/tasks", json={"title": "x", "project_id": "nao-existe"}).status_code == 404
    auth_client.post("/api/tasks", json={"title": "Vence hoje", "due_on": TODAY.isoformat()})
    auth_client.post("/api/tasks", json={"title": "Sem prazo"})
    due = auth_client.get("/api/tasks", params={"due_until": TODAY.isoformat()}).json()
    assert [t["title"] for t in due] == ["Vence hoje"]


def test_projects_and_goals_are_linkable(auth_client):
    project = auth_client.post("/api/projects", json={"name": "Maratona"}).json()
    goal = auth_client.post("/api/goals", json={"name": "Correr 42 km", "project_id": project["id"]}).json()
    note = auth_client.post("/api/notes", json={"title": "Treino", "body": "Plano para [[Correr 42 km]] no [[Maratona]]"}).json()
    assert {l["type"] for l in note["links"]} == {"project", "goal"}
    assert auth_client.get(f"/api/goals/{goal['id']}").json()["backlinks"][0]["id"] == note["id"]
    detail = auth_client.get(f"/api/projects/{project['id']}").json()
    assert detail["goal_count"] == 1 and detail["goals"][0]["name"] == "Correr 42 km"
    assert detail["backlinks"][0]["title"] == "Treino"


# --------------------------------------------------------------------- metas
def test_goal_status_and_progress(auth_client):
    goal = auth_client.post("/api/goals", json={"name": "Ler 12 livros", "why": "Aprender mais", "progress": 25}).json()
    assert goal["status"] == "active" and goal["progress"] == 25
    achieved = auth_client.patch(f"/api/goals/{goal['id']}", json={"status": "achieved"}).json()
    assert achieved["progress"] == 100 and achieved["achieved_at"] is not None
    assert auth_client.post("/api/goals", json={"name": "x", "progress": 120}).status_code == 422
    assert [g["name"] for g in auth_client.get("/api/goals", params={"status": "open"}).json()] == []


def test_delete_goal_keeps_habits(auth_client):
    goal = auth_client.post("/api/goals", json={"name": "Saúde"}).json()
    habit = auth_client.post("/api/habits", json={"name": "Caminhar", "goal_id": goal["id"]}).json()
    assert habit["goal"]["name"] == "Saúde"
    auth_client.delete(f"/api/goals/{goal['id']}")
    assert auth_client.get("/api/habits").json()[0]["goal"] is None


# -------------------------------------------------------------------- hábitos
def test_daily_habit_streak_and_toggle(auth_client):
    habit = auth_client.post("/api/habits", json={"name": "Meditar", "cadence": "daily", "target": 5}).json()
    assert habit["target"] == 1, "hábito diário sempre tem meta 1"
    for n in (1, 2, 3, 5):
        auth_client.post(f"/api/habits/{habit['id']}/check", json={"day": days_ago(n)})
    state = auth_client.get("/api/habits").json()[0]
    assert state["streak"] == 3 and state["done_today"] is False

    state = auth_client.post(f"/api/habits/{habit['id']}/check", json={}).json()
    assert state["streak"] == 4 and state["done_today"] is True and state["period_done"] == 1
    # Alternar de novo desmarca.
    state = auth_client.post(f"/api/habits/{habit['id']}/check", json={}).json()
    assert state["done_today"] is False and state["streak"] == 3
    # Fixar "feito" duas vezes não duplica.
    auth_client.post(f"/api/habits/{habit['id']}/check", json={"done": True})
    state = auth_client.post(f"/api/habits/{habit['id']}/check", json={"done": True}).json()
    assert state["total_checks"] == 5
    assert len(state["recent"]) == 14 and state["recent"][-1] == {"day": TODAY.isoformat(), "done": True}
    assert auth_client.post(f"/api/habits/{habit['id']}/check", json={"day": days_ago(-1)}).status_code == 422


def test_weekly_streak_rules():
    habit = Habit(name="Academia", cadence="weekly", target=3)
    monday = date(2026, 10, 26)  # segunda-feira
    today = monday + timedelta(days=2)  # quarta
    previous = [monday - timedelta(days=7 * w) + timedelta(days=d) for w in (1, 2) for d in (0, 2, 4)]
    # Semana atual com só 1 check-in ainda não conta, mas não quebra a sequência.
    assert habit_streak(habit, set(previous) | {monday}, today) == 2
    # Bateu a meta nesta semana: conta.
    assert habit_streak(habit, set(previous) | {monday, monday + timedelta(days=1), today}, today) == 3
    # Uma semana anterior incompleta interrompe.
    assert habit_streak(habit, set(previous[:3]) | {monday - timedelta(days=14)}, today) == 1
    assert week_start(date(2026, 11, 1)) == date(2026, 10, 26), "domingo pertence à semana iniciada na segunda"


def test_weekly_period_progress(auth_client):
    habit = auth_client.post("/api/habits", json={"name": "Inglês", "cadence": "weekly", "target": 3}).json()
    state = auth_client.post(f"/api/habits/{habit['id']}/check", json={}).json()
    assert state["period_target"] == 3 and state["period_done"] == 1


# ------------------------------------------------------------------- contatos
def test_contact_frequency_and_reconnect(auth_client):
    ana = make_person(auth_client, "Ana")
    bruno = make_person(auth_client, "Bruno")
    carla = make_person(auth_client, "Carla")
    auth_client.patch(f"/api/people/{ana['id']}", json={"contact_every_days": 14, "last_contact_on": days_ago(30)})
    auth_client.patch(f"/api/people/{bruno['id']}", json={"contact_every_days": 30, "last_contact_on": days_ago(10)})
    auth_client.patch(f"/api/people/{carla['id']}", json={"contact_every_days": 7})

    detail = auth_client.get(f"/api/people/{ana['id']}").json()
    assert detail["days_since_contact"] == 30 and detail["contact_overdue_days"] == 16
    assert auth_client.get(f"/api/people/{bruno['id']}").json()["contact_overdue_days"] is None

    names = [i["person"]["name"] for i in auth_client.get("/api/people-reconnect").json()]
    assert names == ["Ana", "Carla"], "mais atrasada (proporcionalmente) primeiro; sem contato conta como atrasado"

    # Uma memória recente com a pessoa conta como contato.
    auth_client.post("/api/memories", json={"content": "Almoço com Ana", "person_ids": [ana["id"]], "occurred_on": days_ago(2)})
    assert auth_client.get(f"/api/people/{ana['id']}").json()["last_contact"] == days_ago(2)

    marked = auth_client.post(f"/api/people/{carla['id']}/contacted", json={}).json()
    assert marked["last_contact"] == TODAY.isoformat()
    assert auth_client.get("/api/people-reconnect").json() == []
    assert auth_client.post(f"/api/people/{carla['id']}/contacted", json={"day": days_ago(-2)}).status_code == 422


# -------------------------------------------------------- caixa, chat e busca
def test_inbox_converts_to_task(auth_client):
    types = auth_client.get("/api/inbox/types").json()["types"]
    assert "task" in types
    item = auth_client.post("/api/inbox", json={"content": "Ligar para o banco\nsobre o cartão"}).json()
    converted = auth_client.post(f"/api/inbox/{item['id']}/convert", json={"type": "task"}).json()
    task = auth_client.get("/api/tasks").json()[0]
    assert converted["processed_id"] == task["id"]
    assert task["title"] == "Ligar para o banco" and task["source"] == "inbox"
    assert "sobre o cartão" in task["notes"]


def test_chat_and_journal_prompt_see_goals(auth_client, fake_ollama):
    auth_client.post("/api/goals", json={"name": "Aprender violão", "why": "Tocar com meus filhos", "progress": 40})
    habit = auth_client.post("/api/habits", json={"name": "Praticar acordes"}).json()
    auth_client.post(f"/api/habits/{habit['id']}/check", json={})

    auth_client.post("/api/ai/chat", json={"message": "Como estão minhas metas?"})
    sent = fake_ollama.requests[-1]["messages"][-1]["content"]
    assert "Aprender violão" in sent and "progresso 40%" in sent
    assert "Praticar acordes" in sent and "sequência atual 1" in sent

    fake_ollama.queue_json({"question": "O que o violão tem te ensinado?"})
    auth_client.post("/api/journal/prompt/ai")
    assert "Meta ativa: Aprender violão" in fake_ollama.requests[-1]["messages"][-1]["content"]


def test_semantic_and_export_cover_growth(auth_client, fake_ollama):
    auth_client.post("/api/goals", json={"name": "Mudar de emprego"})
    auth_client.post("/api/projects", json={"name": "Portfólio"})
    status = auth_client.post("/api/semantic/reindex?wait=true").json()
    assert status["by_type"]["goal"]["indexed"] == 1 and status["by_type"]["project"]["indexed"] == 1
    hit = auth_client.get("/api/semantic/search", params={"q": "carreira", "types": "goal"}).json()
    assert hit[0]["href"].startswith("/metas?abrir=")
    data = auth_client.get("/api/export").json()
    assert data["goals"][0]["name"] == "Mudar de emprego" and data["projects"][0]["name"] == "Portfólio"
