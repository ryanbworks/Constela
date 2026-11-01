import pytest

from tests.conftest import make_person
from tests.test_ai import _read_sse
from tests.test_chat_actions import send


def plan(fake, people, relationships=None, event=False, **extra):
    fake.queue_json({"intent": "record", "extraction": {
        "people": people, "relationships": relationships or [],
        "event": {"is_event": event}, "uncertain": [],
    }, **extra})


def detail(client, name):
    person = next(p for p in client.get("/api/people").json() if p["name"] == name)
    return client.get(f"/api/people/{person['id']}").json()


def test_facts_update_profile_and_reclassify_bad_model_categories(auth_client, fake_ollama):
    plan(fake_ollama, [{"name": "Larissa", "traits": ["gosta muito de animes", "parece gostar de mim", "intolerante a lactose"]}])
    _, answer, _ = send(auth_client, "Larissa gosta muito de animes, parece gostar de mim e é intolerante à lactose")
    assert "sem criar uma memória" in answer
    assert auth_client.get("/api/memories").json()["total"] == 0
    attrs = detail(auth_client, "Larissa")["attributes"]
    assert {(a["kind"], a["value"], a["status"]) for a in attrs} == {
        ("like", "animes", "confirmed"), ("other", "parece gostar de mim", "interpretation"),
        ("care", "intolerante a lactose", "confirmed"),
    }
    assert all(a["memory_id"] is None for a in attrs)


@pytest.mark.parametrize("mode,event,expected", [("profile", True, 0), ("memory", False, 1), ("auto", True, 0), ("auto", False, 0)])
def test_registration_modes(auth_client, fake_ollama, mode, event, expected):
    plan(fake_ollama, [{"name": "Ana", "likes": ["café"]}], event=event)
    send(auth_client, "Ana gosta de café", save_mode=mode)
    assert auth_client.get("/api/memories").json()["total"] == expected
    assert detail(auth_client, "Ana")["attributes"][0]["kind"] == "like"


def test_explicit_no_memory_request_overrides_model_destination(auth_client, fake_ollama):
    plan(fake_ollama, [{"name": "Ana", "likes": ["café"]}], event=True, destination="memory")
    send(auth_client, "Ana gosta de café. Atualize o perfil sem criar uma memória")
    assert auth_client.get("/api/memories").json()["total"] == 0


def test_profile_contradiction_does_not_overwrite_existing_fact(auth_client, fake_ollama):
    make_person(auth_client, "Ana", attributes=[{"kind": "dislike", "value": "café"}])
    plan(fake_ollama, [{"name": "Ana", "likes": ["café"]}])
    _, answer, _ = send(auth_client, "Ana gosta de café")
    assert "contradição" in answer
    person = detail(auth_client, "Ana")
    assert person["attributes"][0]["kind"] == "dislike" and person["open_conflicts"] == 1
    assert auth_client.get("/api/memories").json()["total"] == 0


@pytest.mark.parametrize("label,kind", [("amigas", "friendship"), ("próximas", "other"), ("irmãs", "family"), ("colegas", "acquaintance")])
def test_recovers_explicit_connection_omitted_by_model(auth_client, fake_ollama, label, kind):
    plan(fake_ollama, [{"name": "Ana"}, {"name": "Bia"}])
    _, answer, _ = send(auth_client, f"Ana e Bia são {label}")
    assert "conexão" in answer
    person = detail(auth_client, "Ana")
    assert len(person["relationships"]) == 1 and person["relationships"][0]["type"] == kind
    assert auth_client.get("/api/memories").json()["total"] == 0


@pytest.mark.parametrize("text", ["Ana e Bia gostam de café", "Ana e Bia não são amigas"])
def test_no_connection_from_cooccurrence_or_negated_relation(auth_client, fake_ollama, text):
    # Mesmo se o modelo inventar amizade, a gravação automática a descarta.
    plan(fake_ollama, [{"name": "Ana"}, {"name": "Bia"}],
         [{"person_a": "Ana", "person_b": "Bia", "type": "friendship", "label": "amigas"}])
    send(auth_client, text)
    assert detail(auth_client, "Ana")["relationships"] == []


def test_plural_follow_up_links_two_people_in_focus(auth_client, fake_ollama):
    plan(fake_ollama, [{"name": "Ana", "likes": ["café"]}, {"name": "Bia", "likes": ["chá"]}])
    _, _, conv_id = send(auth_client, "Ana gosta de café e Bia gosta de chá")
    plan(fake_ollama, [])
    send(auth_client, "Elas são próximas", conv_id)
    person = detail(auth_client, "Ana")
    assert len(person["relationships"]) == 1
    assert person["relationships"][0]["person"]["name"] == "Bia"
    assert len(auth_client.get("/api/people").json()) == 2


def test_closeness_is_a_connection_instead_of_a_personality_trait(auth_client, fake_ollama):
    plan(fake_ollama, [{"name": "Ana", "traits": ["próxima"]}, {"name": "Bia", "traits": ["próxima"]}])
    send(auth_client, "Ana e Bia são próximas")
    person = detail(auth_client, "Ana")
    assert len(person["relationships"]) == 1
    assert person["attributes"] == []


def test_profile_mode_survives_name_ambiguity(auth_client, fake_ollama):
    make_person(auth_client, "Ana Silva")
    make_person(auth_client, "Ana Lima")
    plan(fake_ollama, [{"name": "Ana", "likes": ["café"]}], event=True)
    _, _, conv_id = send(auth_client, "Ana gosta de café", save_mode="profile")
    send(auth_client, "2", conv_id)
    assert auth_client.get("/api/memories").json()["total"] == 0
    assert detail(auth_client, "Ana Lima")["attributes"][0]["value"] == "café"


def test_review_can_apply_profile_details_without_creating_memory(auth_client, fake_ollama):
    fake_ollama.queue_json({"people": [{"name": "Ana", "likes": ["café"]}], "relationships": [], "event": {}, "uncertain": []})
    extraction = auth_client.post("/api/ai/extract", json={"text": "Ana gosta de café"}).json()
    proposal = extraction["proposal"]
    proposal["save_memory"] = False
    response = auth_client.post(f"/api/ai/extractions/{extraction['id']}/apply", json=proposal)
    assert response.status_code == 200, response.text
    assert response.json()["memory_id"] is None
    assert auth_client.get("/api/memories").json()["total"] == 0
    assert detail(auth_client, "Ana")["attributes"][0]["value"] == "café"
