"""Flashcards: SM-2, fila de revisão, cards gerados do material (com trecho) e correção pela IA."""

from datetime import date, timedelta

import pytest

from app.services.srs import CardState, preview, schedule
from tests.test_study import subject

TODAY = date(2026, 11, 2)


# ----------------------------------------------------------------- SM-2
@pytest.mark.parametrize("state,grade,interval,ease,reps,lapses", [
    (CardState(), "good", 1, 2.5, 1, 0),
    (CardState(interval_days=1, reps=1), "good", 3, 2.5, 2, 0),
    (CardState(interval_days=3, reps=2), "good", 8, 2.5, 3, 0),  # 3 × 2,5 = 7,5
    (CardState(), "easy", 3, 2.65, 1, 0),
    (CardState(interval_days=10, reps=4), "hard", 12, 2.35, 5, 0),
    (CardState(interval_days=10, reps=4), "again", 0, 2.3, 0, 1),
    (CardState(interval_days=10, ease=1.35, reps=4), "again", 0, 1.3, 0, 1),  # facilidade mínima
])
def test_sm2_table(state, grade, interval, ease, reps, lapses):
    new, due = schedule(state, grade, TODAY)
    assert (new.interval_days, new.ease, new.reps, new.lapses) == (interval, ease, reps, lapses)
    assert due == TODAY + timedelta(days=interval)


def test_preview_shows_each_answer():
    assert preview(CardState(interval_days=3, reps=2), TODAY) == {"again": 0, "hard": 4, "good": 8, "easy": 10}


# ----------------------------------------------------------- fila de revisão
def test_new_card_is_due_today_and_moves_after_review(auth_client):
    english = subject(auth_client)
    card = auth_client.post("/api/flashcards", json={"subject_id": english["id"], "front": "to borrow", "back": "pegar emprestado"}).json()
    assert card["due"] == date.today().isoformat() and card["next_intervals"]["good"] == 1
    assert [c["id"] for c in auth_client.get("/api/flashcards?due=true").json()] == [card["id"]]
    assert auth_client.get("/api/study/summary").json()["cards_due"] == 1

    again = auth_client.post(f"/api/flashcards/{card['id']}/review", json={"grade": "again"}).json()
    assert again["due"] == date.today().isoformat() and again["lapses"] == 1  # volta ainda hoje
    good = auth_client.post(f"/api/flashcards/{card['id']}/review", json={"grade": "good"}).json()
    assert good["due"] == (date.today() + timedelta(days=1)).isoformat()
    assert auth_client.get("/api/flashcards?due=true").json() == []
    listed = auth_client.get("/api/subjects").json()[0]
    assert (listed["cards_total"], listed["cards_due"]) == (1, 0)


def test_suspended_and_archived_cards_leave_the_queue(auth_client):
    english, calc = subject(auth_client), subject(auth_client, "Cálculo")
    a = auth_client.post("/api/flashcards", json={"subject_id": english["id"], "front": "a", "back": "b"}).json()
    auth_client.post("/api/flashcards", json={"subject_id": calc["id"], "front": "c", "back": "d"})
    auth_client.patch(f"/api/flashcards/{a['id']}", json={"suspended": True})
    auth_client.patch(f"/api/subjects/{calc['id']}", json={"archived": True})
    assert auth_client.get("/api/flashcards?due=true").json() == []


def test_review_stats_count_answers_and_retention(auth_client):
    english = subject(auth_client)
    for grade in ("good", "again", "easy", "hard"):
        card = auth_client.post("/api/flashcards", json={"subject_id": english["id"], "front": grade, "back": "x"}).json()
        auth_client.post(f"/api/flashcards/{card['id']}/review", json={"grade": grade})
    stats = auth_client.get("/api/reviews/preview", params={"period": "week"}).json()["stats"]["study"]["cards"]
    assert stats == {"reviews": 4, "retention": 0.5}


# ----------------------------------------------------------- IA no material
MATERIAL = (
    "A mitocôndria é a organela responsável pela respiração celular. "
    "O ribossomo produz proteínas a partir do RNA mensageiro. "
    "O complexo de Golgi modifica e empacota proteínas."
)


def test_generated_cards_must_quote_the_material(auth_client, fake_ollama):
    fake_ollama.queue_json({"cards": [
        {"front": "Qual organela faz a respiração celular?", "back": "A mitocôndria",
         "quote": "A mitocôndria é a organela responsável pela respiração celular"},
        {"front": "O que o ribossomo produz?", "back": "Proteínas", "quote": "O ribossomo produz proteínas"},
        # Trecho inventado: não existe no texto.
        {"front": "O que é o lisossomo?", "back": "Digestão celular", "quote": "O lisossomo faz a digestão celular"},
        # Resposta sem apoio no texto, mesmo com trecho real.
        {"front": "Quem descobriu o Golgi?", "back": "Camillo Golgi em 1898", "quote": "O complexo de Golgi modifica"},
        {"front": "Qual organela faz a respiração celular?", "back": "Mitocôndria", "quote": "A mitocôndria"},  # repetido
    ]})
    result = auth_client.post("/api/flashcards/generate", json={"text": MATERIAL}).json()
    assert [c["front"] for c in result["cards"]] == ["Qual organela faz a respiração celular?", "O que o ribossomo produz?"]
    assert result["dropped"] == 2
    assert result["ai"] == {"kind": "normal", "label": "IA Normal", "model": "qwen3:4b"}
    assert auth_client.get("/api/flashcards").json() == []  # é só uma prévia
    prompt = fake_ollama.requests[-1]["messages"][-1]["content"]
    assert "<texto>" in prompt and "mitocôndria" in prompt


def test_generate_from_note_and_save_batch(auth_client, fake_ollama):
    english = subject(auth_client, "Biologia")
    note = auth_client.post("/api/notes", json={"title": "Organelas", "body": MATERIAL}).json()
    fake_ollama.queue_json({"cards": [{"front": "O que o ribossomo produz?", "back": "Proteínas", "quote": "O ribossomo produz proteínas"}]})
    preview_cards = auth_client.post("/api/flashcards/generate", json={"note_id": note["id"]}).json()["cards"]
    saved = auth_client.post("/api/flashcards/batch", json={
        "subject_id": english["id"], "source_type": "note", "source_id": note["id"], "cards": preview_cards,
    })
    assert saved.status_code == 201
    card = saved.json()[0]
    assert card["source_type"] == "note" and card["source_quote"] == "O ribossomo produz proteínas"
    assert auth_client.post("/api/flashcards/generate", json={"text": "  "}).status_code == 422


def test_check_answer_suggests_grade_without_saving(auth_client, fake_ollama):
    english = subject(auth_client)
    card = auth_client.post("/api/flashcards", json={"subject_id": english["id"], "front": "to borrow", "back": "pegar emprestado"}).json()
    empty = auth_client.post(f"/api/flashcards/{card['id']}/check", json={"answer": ""}).json()
    assert empty["grade"] == "again" and empty["ai"] is None and fake_ollama.requests == []

    fake_ollama.queue_json({"grade": "good", "feedback": "Certo: pegar emprestado."})
    checked = auth_client.post(f"/api/flashcards/{card['id']}/check", json={"answer": "emprestar de alguém"}).json()
    assert checked["grade"] == "good" and checked["ai"]["model"] == "qwen3:4b"
    content = fake_ollama.requests[-1]["messages"][-1]["content"]
    assert "pegar emprestado" in content and "emprestar de alguém" in content
    assert auth_client.get(f"/api/flashcards?subject_id={english['id']}").json()[0]["reps"] == 0  # nada gravado

    fake_ollama.queue_json({"grade": "perfect", "feedback": ""})
    assert auth_client.post(f"/api/flashcards/{card['id']}/check", json={"answer": "x"}).status_code == 502
