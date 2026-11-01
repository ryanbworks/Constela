import pytest

from tests.conftest import make_person
from tests.test_chat_actions import send
from tests.test_profile_ai import detail, plan


@pytest.mark.parametrize("mode", ["profile", "auto"])
def test_model_cannot_turn_tastes_into_memories(auth_client, fake_ollama, mode):
    plan(fake_ollama, [{"name": "Ana", "likes": ["café", "animes"], "interests": ["astronomia"], "preferences": ["azul"]}],
         event=True, destination="memory")
    _, answer, _ = send(auth_client, "Ana gosta de café e animes, se interessa por astronomia e prefere azul", save_mode=mode)
    assert auth_client.get("/api/memories").json()["total"] == 0
    assert "sem criar uma memória" in answer
    assert "Gosta de: café" in answer and "Gosta de: animes" in answer
    assert "Interesse: astronomia" in answer and "Preferência: azul" in answer


def test_api_defaults_to_profile_even_for_event_like_text(auth_client, fake_ollama):
    plan(fake_ollama, [{"name": "Ana", "likes": ["café"]}], event=True, destination="memory")
    send(auth_client, "Almocei com Ana ontem e ela gosta de café")
    assert auth_client.get("/api/memories").json()["total"] == 0


@pytest.mark.parametrize("text,expected", [
    ("Ana gosta de café desde ontem", 0),
    ("Ana faz aniversário amanhã e gosta de café", 0),
    ("Descobri que Ana gosta de café", 0),
    ("Não almocei com Ana, ela gosta de café", 0),
    ("Almocei com Ana ontem. Ela gosta de café", 1),
    ("Salve isso como uma memória: Ana gosta de café", 1),
    ("Não quero criar memória. Ana gosta de café", 0),
])
def test_auto_mode_checks_the_user_text_not_model_flags(auth_client, fake_ollama, text, expected):
    plan(fake_ollama, [{"name": "Ana", "likes": ["café"]}], event=True, destination="memory")
    send(auth_client, text, save_mode="auto")
    assert auth_client.get("/api/memories").json()["total"] == expected


def test_interpretation_preview_defaults_to_no_memory_and_knows_selected_person(auth_client, fake_ollama):
    ana = make_person(auth_client, "Ana")
    fake_ollama.queue_json({"people": [{"name": "Ana", "likes": ["café"]}], "relationships": [], "event": {"is_event": True}, "uncertain": []})
    response = auth_client.post("/api/ai/extract", json={"text": "Ela gosta de café", "person_ids": [ana["id"]]})
    assert response.status_code == 201, response.text
    extraction = response.json()
    assert extraction["proposal"]["save_memory"] is False
    assert extraction["proposal"]["people"][0]["match_id"] == ana["id"]
    assert "Ana" in fake_ollama.requests[0]["messages"][-1]["content"]
    result = auth_client.post(f"/api/ai/extractions/{extraction['id']}/apply", json=extraction["proposal"])
    assert result.status_code == 200
    assert result.json()["memory_id"] is None
    assert auth_client.get("/api/memories").json()["total"] == 0
    assert detail(auth_client, "Ana")["attributes"][0]["value"] == "café"


def test_repeated_fact_is_not_reported_as_a_new_addition(auth_client, fake_ollama):
    make_person(auth_client, "Ana", attributes=[{"kind": "like", "value": "café"}])
    plan(fake_ollama, [{"name": "Ana", "likes": ["café"]}])
    _, answer, _ = send(auth_client, "Ana gosta de café")
    assert "Não acrescentei novos detalhes" in answer
    assert "Gosta de: café" not in answer
    assert len(detail(auth_client, "Ana")["attributes"]) == 1
    assert auth_client.get("/api/memories").json()["total"] == 0


def test_switching_to_profile_before_resolving_ambiguity_does_not_create_memory(auth_client, fake_ollama):
    make_person(auth_client, "Ana Lima")
    make_person(auth_client, "Ana Silva")
    plan(fake_ollama, [{"name": "Ana", "likes": ["café"]}], event=True, destination="memory")
    _, _, conv_id = send(auth_client, "Ana gosta de café", save_mode="memory")
    send(auth_client, "1", conv_id, save_mode="profile")
    assert auth_client.get("/api/memories").json()["total"] == 0
