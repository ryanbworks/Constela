"""Estudos: matérias, timer no servidor, sessões, progresso da semana e revisão."""

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select

from app.database import SessionLocal
from app.models import StudySession
from app.services.growth import week_start


def subject(client, name="Inglês", **extra):
    response = client.post("/api/subjects", json={"name": name, **extra})
    assert response.status_code == 201, response.text
    return response.json()


def shift_running(minutes: int) -> None:
    """Simula tempo passando: o timer aberto começou ``minutes`` atrás."""
    with SessionLocal() as db:
        running = db.scalar(select(StudySession).where(StudySession.ended_at.is_(None)))
        running.started_at = datetime.now(timezone.utc) - timedelta(minutes=minutes)
        db.commit()


def test_subject_crud_and_link(auth_client):
    english = subject(auth_client, weekly_target_minutes=180, description="Foco em conversação")
    assert english["week_minutes"] == 0 and english["remaining_minutes"] == 180
    changed = auth_client.patch(f"/api/subjects/{english['id']}", json={"weekly_target_minutes": 120}).json()
    assert changed["weekly_target_minutes"] == 120
    note = auth_client.post("/api/notes", json={"title": "Vocabulário", "body": "Palavras novas de [[Inglês]]"}).json()
    detail = auth_client.get(f"/api/subjects/{english['id']}").json()
    assert [b["title"] for b in detail["backlinks"]] == ["Vocabulário"]
    lookup = auth_client.get("/api/entities/lookup", params={"q": "ingl"}).json()
    assert lookup[0]["type"] == "subject" and lookup[0]["href"] == f"/estudos?materia={english['id']}"
    auth_client.patch(f"/api/subjects/{english['id']}", json={"archived": True})
    assert auth_client.get("/api/subjects").json() == []
    assert len(auth_client.get("/api/subjects?archived=true").json()) == 1
    assert auth_client.delete(f"/api/subjects/{english['id']}").status_code == 200
    assert auth_client.get(f"/api/notes/{note['id']}").status_code == 200


def test_timer_runs_on_server_and_stops(auth_client):
    english = subject(auth_client)
    started = auth_client.post("/api/study/timer/start", json={"subject_id": english["id"]}).json()
    assert started["active"]["running"] is True and started["active"]["subject"]["name"] == "Inglês"
    assert auth_client.get("/api/study/timer").json()["active"]["id"] == started["active"]["id"]
    shift_running(25)
    stopped = auth_client.post("/api/study/timer/stop", json={"focus": 4, "notes": "capítulo 3"}).json()
    assert stopped["active"] is None
    assert stopped["finished"]["minutes"] == 25 and stopped["finished"]["focus"] == 4
    assert auth_client.get("/api/study/timer").json()["active"] is None
    assert auth_client.post("/api/study/timer/stop", json={}).status_code == 422


def test_short_timer_is_discarded(auth_client):
    english = subject(auth_client)
    auth_client.post("/api/study/timer/start", json={"subject_id": english["id"]})
    stopped = auth_client.post("/api/study/timer/stop", json={}).json()
    assert stopped["finished"] is None
    assert auth_client.get("/api/study/sessions").json() == []


def test_starting_another_subject_finishes_the_previous(auth_client):
    english, calc = subject(auth_client), subject(auth_client, "Cálculo")
    auth_client.post("/api/study/timer/start", json={"subject_id": english["id"]})
    shift_running(30)
    switched = auth_client.post("/api/study/timer/start", json={"subject_id": calc["id"]}).json()
    assert switched["active"]["subject"]["name"] == "Cálculo"
    assert switched["finished"]["subject"]["name"] == "Inglês" and switched["finished"]["minutes"] == 30
    again = auth_client.post("/api/study/timer/start", json={"subject_id": calc["id"]}).json()
    assert again["active"]["id"] == switched["active"]["id"] and again["finished"] is None


def test_forgotten_timer_is_closed_for_review(auth_client):
    english = subject(auth_client)
    auth_client.post("/api/study/timer/start", json={"subject_id": english["id"]})
    shift_running(6 * 60)
    timer = auth_client.get("/api/study/timer").json()
    assert timer["active"] is None
    assert timer["auto_closed"]["minutes"] == 240 and timer["auto_closed"]["auto_closed"] is True
    fixed = auth_client.patch(f"/api/study/sessions/{timer['auto_closed']['id']}", json={"minutes": 50}).json()
    assert fixed["minutes"] == 50 and fixed["auto_closed"] is False


def test_manual_sessions_progress_and_streak(auth_client):
    english = subject(auth_client, weekly_target_minutes=120)
    today = date.today()
    auth_client.post("/api/study/sessions", json={"subject_id": english["id"], "minutes": 40})
    yesterday = today - timedelta(days=1)
    auth_client.post("/api/study/sessions", json={"subject_id": english["id"], "minutes": 30, "day": yesterday.isoformat()})
    summary = auth_client.get("/api/study/summary").json()
    in_week = 40 + (30 if yesterday >= week_start(today) else 0)
    assert summary["total_minutes"] == in_week and summary["target_minutes"] == 120
    assert summary["subjects"][0]["remaining_minutes"] == 120 - in_week
    assert summary["streak"] == 2
    assert [s["minutes"] for s in summary["today"]] == [40]
    tomorrow = (today + timedelta(days=1)).isoformat()
    assert auth_client.post("/api/study/sessions", json={"subject_id": english["id"], "minutes": 10, "day": tomorrow}).status_code == 422
    assert auth_client.post("/api/study/sessions", json={"subject_id": english["id"], "minutes": 0}).status_code == 422


def test_review_stats_and_export_include_study(auth_client):
    english = subject(auth_client)
    auth_client.post("/api/study/sessions", json={"subject_id": english["id"], "minutes": 45})
    preview = auth_client.get("/api/reviews/preview", params={"period": "week"}).json()
    assert preview["stats"]["study"]["total_minutes"] == 45
    assert preview["stats"]["study"]["subjects"][0]["name"] == "Inglês"
    from app.services.reflection import build_review_facts

    with SessionLocal() as db:
        start, end = date.fromisoformat(preview["start"]), date.today()
        facts = build_review_facts(db, start, end, preview["stats"])
    assert any("Estudo no período: 45 min em 1 dia(s) (Inglês 45 min)" in f["text"] for f in facts)
    export = auth_client.get("/api/export").json()
    assert export["subjects"][0]["name"] == "Inglês" and export["study_sessions"][0]["minutes"] == 45


def test_chat_context_knows_study_progress(auth_client, fake_ollama):
    english = subject(auth_client, weekly_target_minutes=180)
    auth_client.post("/api/study/sessions", json={"subject_id": english["id"], "minutes": 60})
    response = auth_client.post("/api/ai/chat", json={"message": "Quanto estudei de inglês essa semana?"})
    assert response.status_code == 200
    prompt = fake_ollama.requests[-1]["messages"][-1]["content"]
    assert "60 min estudados nesta semana de uma meta de 180 min" in prompt
