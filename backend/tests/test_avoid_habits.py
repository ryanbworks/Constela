"""Hábitos de evitar: dias sem, recaídas com motivo, chat e revisão."""

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select

from app.database import SessionLocal
from app.models import Habit
from tests.test_chat_actions import send
from tests.test_chat_project import act


def avoid(client, name="TikTok", days_ago=0):
    habit = client.post("/api/habits", json={"name": name, "kind": "avoid", "cadence": "weekly", "target": 3}).json()
    if days_ago:
        with SessionLocal() as db:
            row = db.scalar(select(Habit).where(Habit.id == habit["id"]))
            row.created_at = datetime.now(timezone.utc) - timedelta(days=days_ago)
            db.commit()
    return habit


def habits(client):
    return {h["name"]: h for h in client.get("/api/habits").json()}


def test_avoid_habit_counts_days_since_creation_or_last_slip(auth_client):
    created = avoid(auth_client, days_ago=10)
    assert created["kind"] == "avoid" and created["cadence"] == "daily" and created["target"] == 1
    tiktok = habits(auth_client)["TikTok"]
    assert tiktok["streak"] == 10 and tiktok["done_today"] is True and tiktok["last_slip"] is None

    three_days_ago = (date.today() - timedelta(days=3)).isoformat()
    slipped = auth_client.post(f"/api/habits/{created['id']}/slip", json={"day": three_days_ago, "note": "tava ansioso"}).json()
    assert slipped["streak"] == 3 and slipped["last_slip"] == three_days_ago and slipped["done_today"] is True

    today = auth_client.post(f"/api/habits/{created['id']}/slip", json={"note": "na cama"}).json()
    assert today["streak"] == 0 and today["done_today"] is False
    again = auth_client.post(f"/api/habits/{created['id']}/slip", json={"note": "de novo"}).json()
    assert again["total_checks"] == 2  # mesmo dia: junta os motivos, não duplica


def test_slip_rules(auth_client):
    build = auth_client.post("/api/habits", json={"name": "Ler"}).json()
    assert build["kind"] == "build"
    assert auth_client.post(f"/api/habits/{build['id']}/slip", json={}).status_code == 409
    tiktok = avoid(auth_client)
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    assert auth_client.post(f"/api/habits/{tiktok['id']}/slip", json={"day": tomorrow}).status_code == 422


def test_chat_records_slip_without_judging(auth_client, fake_ollama):
    tiktok = avoid(auth_client, days_ago=8)
    act(fake_ollama, kind="habit_slip", target="TikTok", text="tava ansioso")
    _, answer, _ = send(auth_client, "Vi 1h de TikTok na cama, tava ansioso")
    assert answer.startswith("Registrei, sem drama: a sequência de **TikTok** recomeça. Antes disso foram 8 dia(s) sem.")
    assert "tava ansioso" in answer
    state = habits(auth_client)["TikTok"]
    assert state["streak"] == 0 and state["id"] == tiktok["id"]
    assert "<evitar>['TikTok']</evitar>" in fake_ollama.requests[-1]["messages"][-1]["content"]


def test_chat_slip_without_avoid_habit_explains(auth_client, fake_ollama):
    auth_client.post("/api/habits", json={"name": "Ler"})
    act(fake_ollama, kind="habit_slip", target="tiktok")
    events, answer, _ = send(auth_client, "Vi tiktok demais hoje")
    assert "hábito do tipo Evitar" in answer and events[-1][1]["data_changed"] is False


def test_build_check_never_marks_an_avoid_habit(auth_client, fake_ollama):
    avoid(auth_client)
    auth_client.post("/api/habits", json={"name": "Treinar"})
    act(fake_ollama, kind="habit_check", target="TikTok")
    _, answer, _ = send(auth_client, "Fiz TikTok hoje")
    assert habits(auth_client)["TikTok"]["streak"] == 0 and habits(auth_client)["TikTok"]["total_checks"] == 0
    assert answer.startswith("Qual hábito você quer marcar?") or "Treinar" in answer


def test_review_counts_slips_and_reasons(auth_client):
    tiktok = avoid(auth_client, days_ago=5)
    auth_client.post(f"/api/habits/{tiktok['id']}/slip", json={"note": "tédio na fila"})
    stats = auth_client.get("/api/reviews/preview", params={"period": "week"}).json()["stats"]
    item = stats["avoid"][0]
    assert item["name"] == "TikTok" and item["slips"] == 1 and item["notes"] == ["tédio na fila"]
    assert sum(item["by_period"].values()) == 1
    habit = next(h for h in stats["habits"] if h["name"] == "TikTok")
    assert habit["kind"] == "avoid" and habit["done"] == habit["expected"] - 1

    from app.services.reflection import build_review_facts

    with SessionLocal() as db:
        facts = build_review_facts(db, date.fromisoformat(auth_client.get("/api/reviews/preview").json()["start"]), date.today(), stats)
    line = next(f["text"] for f in facts if "Hábito de evitar" in f["text"])
    assert "1 recaída(s) no período" in line and "tédio na fila" in line
