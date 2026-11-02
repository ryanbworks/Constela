"""Registro de decisões, revisões semanais/mensais (números + reflexão citada), resurfacing e painel Hoje."""

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select, update

from app.database import SessionLocal
from app.models import Entity, Habit, Note, Review
from app.services import reflection
from app.services.ai_context import build_context
from app.services.reflection import last_closed_period, parse_insights, period_bounds
from app.services.resurfacing import rediscover
from tests.conftest import make_person

TODAY = date.today()
LAST_WEEK_START, LAST_WEEK_END = period_bounds("week", TODAY - timedelta(days=7))


def iso(day: date) -> str:
    return day.isoformat()


def backdate(model, item_id: str, when: date) -> None:
    model = Entity if model is Note else model  # a data de criação das notas fica na tabela de entidades
    with SessionLocal() as db:
        stamp = datetime.combine(when, datetime.min.time(), tzinfo=timezone.utc) + timedelta(hours=12)
        db.execute(update(model).where(model.id == item_id).values(created_at=stamp))
        db.commit()


# ================================================================== decisões
def test_decision_lifecycle(auth_client):
    marina = make_person(auth_client, "Marina Souza")
    created = auth_client.post("/api/decisions", json={
        "title": "Aceitar a proposta da empresa X",
        "context": "Conversei com [[Marina Souza]] sobre a vaga.",
        "options": "Ficar ou aceitar",
        "choice": "Aceitar",
        "reasoning": "Mais aprendizado",
        "expected": "Crescer como líder em 6 meses",
        "decided_on": iso(TODAY - timedelta(days=200)),
        "review_on": iso(TODAY - timedelta(days=1)),
    })
    assert created.status_code == 201, created.text
    decision = created.json()
    assert decision["status"] == "open" and decision["due"] is True and decision["days_until_review"] == -1
    assert [l["name"] for l in decision["links"]] == ["Marina Souza"]

    assert [d["id"] for d in auth_client.get("/api/decisions", params={"status": "due"}).json()] == [decision["id"]]

    reviewed = auth_client.post(f"/api/decisions/{decision['id']}/review", json={
        "outcome": "Cresci, mas com mais estresse", "outcome_rating": "as_expected", "lesson": "Negociar prazos antes",
    }).json()
    assert reviewed["status"] == "reviewed" and reviewed["reviewed_at"] and reviewed["due"] is False
    assert auth_client.get("/api/decisions", params={"status": "due"}).json() == []
    assert auth_client.get("/api/decisions", params={"q": "prazos"}).json()[0]["id"] == decision["id"]

    reopened = auth_client.post(f"/api/decisions/{decision['id']}/reopen").json()
    assert reopened["status"] == "open" and reopened["reviewed_at"] is None and reopened["outcome"]

    # A pessoa mostra a decisão em "Mencionado em".
    backlinks = auth_client.get(f"/api/backlinks/{marina['id']}").json()
    assert [(b["source_type"], b["href"]) for b in backlinks] == [("decision", f"/decisoes?abrir={decision['id']}")]

    assert auth_client.delete(f"/api/decisions/{decision['id']}").status_code == 200
    assert auth_client.get(f"/api/decisions/{decision['id']}").status_code == 404


def test_decision_validation_and_order(auth_client):
    future = auth_client.post("/api/decisions", json={"title": "x", "decided_on": iso(TODAY + timedelta(days=1))})
    assert future.status_code == 422
    before = auth_client.post("/api/decisions", json={"title": "x", "review_on": iso(TODAY - timedelta(days=3))})
    assert before.status_code == 422, "revisão antes da decisão"
    assert auth_client.post("/api/decisions", json={"title": "  "}).status_code == 422

    later = auth_client.post("/api/decisions", json={"title": "Depois", "review_on": iso(TODAY + timedelta(days=90))}).json()
    no_date = auth_client.post("/api/decisions", json={"title": "Sem revisão"}).json()
    due = auth_client.post("/api/decisions", json={"title": "Vence hoje", "review_on": iso(TODAY)}).json()
    assert due["decided_on"] == iso(TODAY), "padrão é hoje"
    order = [d["title"] for d in auth_client.get("/api/decisions").json()]
    assert order == ["Vence hoje", "Depois", "Sem revisão"]

    cleared = auth_client.patch(f"/api/decisions/{later['id']}", json={"review_on": None}).json()
    assert cleared["review_on"] is None and cleared["title"] == "Depois"
    assert auth_client.patch(f"/api/decisions/{no_date['id']}", json={"title": None}).json()["title"] == "Sem revisão"


def test_decisions_reach_the_chat_context(auth_client):
    auth_client.post("/api/decisions", json={
        "title": "Mudar de emprego", "choice": "Ficar mais um ano", "reasoning": "Bônus de retenção",
    })
    with SessionLocal() as db:
        by_keyword = build_context(db, "por que fiquei no emprego?")
        generic = build_context(db, "quais decisões eu tomei?")
    assert any("Mudar de emprego" in f.text and "Bônus de retenção" in f.text for f in by_keyword.facts)
    assert any(f.ref.startswith("decision:") for f in generic.facts)


# =================================================================== períodos
def test_period_bounds_and_closed_period():
    assert period_bounds("week", date(2026, 11, 4)) == (date(2026, 11, 2), date(2026, 11, 8))
    assert period_bounds("month", date(2026, 2, 10)) == (date(2026, 2, 1), date(2026, 2, 28))
    assert period_bounds("month", date(2028, 2, 10)) == (date(2028, 2, 1), date(2028, 2, 29))
    assert period_bounds("month", date(2026, 12, 31)) == (date(2026, 12, 1), date(2026, 12, 31))
    # Domingo antes das 20h: ainda vale a semana anterior; depois das 20h, a atual.
    sunday = date(2026, 11, 8)
    assert last_closed_period("week", datetime.combine(sunday, datetime.min.time()).replace(hour=19)) == (date(2026, 10, 26), date(2026, 11, 1))
    assert last_closed_period("week", datetime.combine(sunday, datetime.min.time()).replace(hour=21)) == (date(2026, 11, 2), sunday)
    assert last_closed_period("month", datetime(2026, 11, 15, 10)) == (date(2026, 10, 1), date(2026, 10, 31))


# ============================================================== estatísticas
def _seed_last_week(client) -> dict:
    marina = make_person(client, "Marina")
    client.put(f"/api/journal/{iso(LAST_WEEK_START)}", json={"content": "Cansado depois da reunião longa.", "mood": 2, "energy": 2})
    client.put(f"/api/journal/{iso(LAST_WEEK_START + timedelta(days=2))}", json={"content": "Corri cedo e o dia rendeu.", "mood": 4, "energy": 5})
    client.post("/api/memories", json={"content": "Almoço com a Marina", "person_ids": [marina["id"]], "occurred_on": iso(LAST_WEEK_START + timedelta(days=1))})
    habit = client.post("/api/habits", json={"name": "Correr", "cadence": "weekly", "target": 3}).json()
    backdate(Habit, habit["id"], LAST_WEEK_START - timedelta(days=30))
    for offset in (0, 2):
        client.post(f"/api/habits/{habit['id']}/check", json={"day": iso(LAST_WEEK_START + timedelta(days=offset))})
    client.post("/api/decisions", json={"title": "Treinar de manhã", "decided_on": iso(LAST_WEEK_START + timedelta(days=2))})
    return {"marina": marina, "habit": habit}


def test_stats_are_computed_by_the_server(auth_client):
    seeded = _seed_last_week(auth_client)
    with SessionLocal() as db:
        stats = reflection.compute_stats(db, LAST_WEEK_START, LAST_WEEK_END, TODAY)
    assert stats["days"] == 7 and stats["journal_entries"] == 2
    assert stats["mood_avg"] == 3.0 and stats["energy_avg"] == 3.5
    assert stats["habits"] == [{"id": seeded["habit"]["id"], "name": "Correr", "cadence": "weekly", "kind": "build", "done": 2, "expected": 3, "rate": 0.67}]
    assert stats["habit_rate"] == 0.67
    assert stats["people_contacted"] == [{"id": seeded["marina"]["id"], "name": "Marina"}]
    assert stats["decisions_made"] == 1 and stats["has_activity"] is True

    preview = auth_client.get("/api/reviews/preview", params={"period": "week"}).json()
    assert preview["status"] == "preview" and preview["start"] == iso(period_bounds("week", TODAY)[0])


# ================================================================== revisões
def test_review_keeps_only_cited_insights(auth_client, fake_ollama):
    _seed_last_week(auth_client)
    fake_ollama.queue_json({
        "insights": [
            {"text": "O humor caiu no dia da reunião longa [F2] e subiu quando você correu cedo.", "facts": ["F2", "f3"]},
            {"text": "Você parece mais feliz quando dorme bem.", "facts": []},
            {"text": "Observação com código inexistente.", "facts": ["F99"]},
        ],
        "question": "O que tornaria as manhãs de corrida mais frequentes",
    })
    response = auth_client.post("/api/reviews", params={"wait": True}, json={"period": "week", "day": iso(LAST_WEEK_START)})
    assert response.status_code == 201, response.text
    review = response.json()
    assert review["status"] == "ready" and review["start"] == iso(LAST_WEEK_START) and review["end"] == iso(LAST_WEEK_END)
    assert review["content"].splitlines()[0] == "- O humor caiu no dia da reunião longa e subiu quando você correu cedo. [F2][F3]"
    assert "dorme bem" not in review["content"] and "inexistente" not in review["content"]
    assert review["content"].endswith("**Para levar adiante:** O que tornaria as manhãs de corrida mais frequentes?")

    facts = {f["label"]: f for f in review["facts"]}
    assert facts["F1"]["ref"] == "stats:journal"
    by_ref = {f["ref"].split(":")[0]: f for f in reversed(review["facts"])}
    assert by_ref["journal"]["href"] == f"/diario?dia={iso(LAST_WEEK_START)}"
    assert by_ref["decision"]["href"].startswith("/decisoes?abrir=")
    sent = fake_ollama.requests[-1]
    assert "Cansado depois da reunião" in sent["messages"][1]["content"]
    assert sent["format"]["required"] == ["insights", "question"]

    # Refazer o mesmo período reaproveita o registro (um por período).
    fake_ollama.queue_json({"insights": [], "question": ""})
    again = auth_client.post(f"/api/reviews/{review['id']}/regenerate", params={"wait": True}).json()
    assert again["id"] == review["id"] and again["status"] == "stats_only" and "citações" in again["error"]
    assert len(auth_client.get("/api/reviews").json()) == 1


def test_review_without_personal_records_skips_the_ai(auth_client, fake_ollama):
    habit = auth_client.post("/api/habits", json={"name": "Ler"}).json()
    backdate(Habit, habit["id"], LAST_WEEK_START - timedelta(days=3))
    auth_client.post(f"/api/habits/{habit['id']}/check", json={"day": iso(LAST_WEEK_START)})
    review = auth_client.post("/api/reviews", params={"wait": True}, json={"period": "week", "day": iso(LAST_WEEK_START)}).json()
    assert review["status"] == "stats_only" and fake_ollama.requests == []
    assert review["stats"]["habits"][0]["done"] == 1 and review["stats"]["habits"][0]["expected"] == 7


def test_review_ai_offline_keeps_numbers(auth_client, fake_ollama):
    _seed_last_week(auth_client)
    fake_ollama.available = False
    review = auth_client.post("/api/reviews", params={"wait": True}, json={"period": "month", "day": iso(LAST_WEEK_START)}).json()
    assert review["status"] == "failed" and "indisponível" in review["error"]
    assert review["stats"]["journal_entries"] >= 2 and review["content"] == ""


def test_parse_insights_is_strict():
    labels = {"F1", "F2"}
    assert parse_insights('{"insights": "nada", "question": "Oi?"}', labels)[0] == []
    insights, question = parse_insights('{"insights": [{"text": "Curto", "facts": ["F1"]}], "question": "Hm"}', labels)
    assert insights == [] and question == "", "texto curto demais e pergunta vazia"
    try:
        parse_insights("isso não é json", labels)
    except reflection.AIError:
        pass
    else:
        raise AssertionError("JSON inválido deveria falhar")


def test_due_reviews_are_created_once_and_only_with_activity(auth_client):
    now = datetime.now()
    with SessionLocal() as db:
        assert reflection.ensure_due_reviews(db, now) == []
    week_start, _ = last_closed_period("week", now)
    auth_client.put(f"/api/journal/{iso(week_start)}", json={"content": "Dia tranquilo", "mood": 4})
    with SessionLocal() as db:
        created = reflection.ensure_due_reviews(db, now)
        db.commit()
        assert {(r.period, r.start) for r in created} >= {("week", week_start)}
        assert reflection.ensure_due_reviews(db, now) == []
        assert all(r.status == "pending" for r in db.scalars(select(Review)))


# =============================================================== resurfacing
def test_on_this_day_and_rediscover(auth_client):
    year_ago = TODAY.replace(year=TODAY.year - 1) if not (TODAY.month == 2 and TODAY.day == 29) else date(TODAY.year - 1, 2, 28)
    two_years = year_ago.replace(year=year_ago.year - 1)
    ana = make_person(auth_client, "Ana")
    auth_client.put(f"/api/journal/{iso(year_ago)}", json={"content": "Primeiro dia no curso de cerâmica."})
    auth_client.put(f"/api/journal/{iso(TODAY)}", json={"content": "Hoje não entra no 'neste dia'."})
    auth_client.post("/api/memories", json={"content": "Ana passou na prova", "person_ids": [ana["id"]], "occurred_on": iso(two_years)})

    old = auth_client.post("/api/notes", json={"title": "Ideia antiga", "body": "Um app de receitas."}).json()
    pinned = auth_client.post("/api/notes", json={"title": "Princípios", "body": "Menos, porém melhor.", "pinned": True}).json()
    auth_client.post("/api/notes", json={"title": "Nota nova", "body": "Recente demais."})
    backdate(Note, old["id"], TODAY - timedelta(days=400))
    backdate(Note, pinned["id"], TODAY - timedelta(days=90))

    data = auth_client.get("/api/resurface").json()
    kinds = [(i["type"], i["years_ago"]) for i in data["on_this_day"]]
    assert kinds == [("journal", 1), ("memory", 2)]
    assert data["on_this_day"][1]["people"] == [{"id": ana["id"], "name": "Ana"}]
    assert data["on_this_day"][0]["href"] == f"/diario?dia={iso(year_ago)}"

    picks = {auth_client.get("/api/resurface", params={"day": iso(TODAY + timedelta(days=i))}).json()["rediscover"]["id"] for i in range(25)}
    assert picks == {old["id"], pinned["id"]}, "nota recente nunca aparece"
    assert data["rediscover"]["id"] == auth_client.get("/api/resurface").json()["rediscover"]["id"], "mesma nota o dia todo"
    with SessionLocal() as db:
        counts = {}
        for i in range(400):
            pick = rediscover(db, TODAY + timedelta(days=i))["id"]
            counts[pick] = counts.get(pick, 0) + 1
    assert counts[pinned["id"]] > counts[old["id"]], "fixadas aparecem mais"


# ======================================================================= hoje
def test_today_panel(auth_client):
    auth_client.post("/api/habits", json={"name": "Meditar"})
    auth_client.post("/api/tasks", json={"title": "Pagar conta", "due_on": iso(TODAY - timedelta(days=1))})
    auth_client.post("/api/tasks", json={"title": "Sem prazo"})
    auth_client.post("/api/decisions", json={"title": "Trocar de plano", "review_on": iso(TODAY)})
    make_person(auth_client, "Bia", birth={"day": TODAY.day, "month": TODAY.month})
    friend = make_person(auth_client, "Caio")
    auth_client.patch(f"/api/people/{friend['id']}", json={"contact_every_days": 30})

    today = auth_client.get("/api/today").json()
    assert today["date"] == iso(TODAY) and today["journal_written"] is False and today["prompt"]
    assert [h["name"] for h in today["habits"]] == ["Meditar"]
    assert [t["title"] for t in today["tasks_due"]] == ["Pagar conta"]
    assert [d["title"] for d in today["decisions_due"]] == ["Trocar de plano"]
    assert [b["person"]["name"] for b in today["birthdays"]] == ["Bia"]
    assert [r["person"]["name"] for r in today["reconnect"]] == ["Caio"]
    assert today["latest_review"] is None

    auth_client.put(f"/api/journal/{iso(TODAY)}", json={"mood": 3})
    assert auth_client.get("/api/today").json()["journal_written"] is True


def test_export_includes_decisions_and_reviews(auth_client, fake_ollama):
    auth_client.post("/api/decisions", json={"title": "Comprar bicicleta", "expected": "Ir ao trabalho pedalando"})
    data = auth_client.get("/api/export").json()
    assert data["decisions"][0]["title"] == "Comprar bicicleta" and data["reviews"] == []
