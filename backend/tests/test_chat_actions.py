import pytest

from tests.conftest import make_person
from tests.test_ai import MARINA_TEXT, _read_sse, marina_output


def record(fake, **extraction):
    fake.queue_json({"intent": "record", "extraction": marina_output(**extraction)})


def send(client, text, conversation_id=None, **extra):
    response = client.post("/api/ai/chat", json={"message": text, "conversation_id": conversation_id, **extra})
    assert response.status_code == 200, response.text
    events = _read_sse(response)
    answer = "".join(data["t"] for event, data in events if event == "token")
    return events, answer, events[0][1]["conversation_id"]


def test_chat_registers_people_attributes_relationship_and_memory(auth_client, fake_ollama):
    record(fake_ollama)
    events, answer, conv_id = send(auth_client, MARINA_TEXT, save_mode="memory")
    assert events[-1][0] == "done" and events[-1][1]["data_changed"] is True
    assert "Salvei" in answer and "Cadastrei: Marina, Lucas" in answer
    people = {p["name"]: p for p in auth_client.get("/api/people").json()}
    assert set(people) == {"Marina", "Lucas"}
    detail = auth_client.get(f"/api/people/{people['Marina']['id']}").json()
    assert detail["occupation"] == "design"
    assert [a["value"] for a in detail["attributes"]] == ["gatos"]
    assert detail["relationships"][0]["person"]["name"] == "Lucas"
    assert auth_client.get("/api/memories").json()["total"] == 1
    assert auth_client.get("/api/ai/extractions").json() == []
    messages = auth_client.get(f"/api/ai/conversations/{conv_id}").json()["messages"]
    assert [m["role"] for m in messages] == ["user", "assistant"]
    assert messages[-1]["content"] == answer
    assert messages[-1]["context"]
    assert len(fake_ollama.requests) == 1  # Confirmação do servidor, sem outra geração.


def test_personal_account_from_real_model_saves_without_requiring_event_date(auth_client, fake_ollama):
    text = "Eu conheço Larissa, conheço ela desde o aniversário do meu sobrinho caio, que infelizmente já faleceu"
    # Formato observado no homelab-qwen:latest: inclui dúvida sobre a data,
    # mas isso não impede registrar as pessoas e preservar o relato original.
    fake_ollama.queue_json({"intent": "record", "extraction": {
        "event": {"is_event": True, "summary": "Conheci Larissa no aniversário do meu sobrinho Caio"},
        "people": [{"name": "Larissa", "nicknames": [], "relation_to_user": "", "traits": []},
                   {"name": "Caio", "nicknames": [], "relation_to_user": "", "traits": []}],
        "relationships": [], "uncertain": ["O aniversário do sobrinho Caio foi celebrado quando?"],
    }})
    events, answer, _ = send(auth_client, text, save_mode="memory")
    assert events[-1][1]["data_changed"] is True
    assert "Salvei" in answer and "Larissa" in answer and "Caio" in answer
    people = auth_client.get("/api/people").json()
    assert {p["name"] for p in people} == {"Larissa", "Caio"}
    memory = auth_client.get("/api/memories").json()["items"][0]
    assert memory["content"] == text
    assert memory["occurred_on"] is None
    for person in people:
        detail = auth_client.get(f"/api/people/{person['id']}").json()
        assert detail["birth"] is None


def test_chat_links_existing_person_and_flags_contradictions(auth_client, fake_ollama):
    marina = make_person(auth_client, "Marina", attributes=[{"kind": "dislike", "value": "gatos"}])
    record(fake_ollama, people=[{"name": "Marina", "likes": ["gatos"]}], relationships=[])
    _, answer, _ = send(auth_client, "Marina gosta de gatos")
    assert "contradição" in answer
    assert len(auth_client.get("/api/people").json()) == 1
    detail = auth_client.get(f"/api/people/{marina['id']}").json()
    assert [a["kind"] for a in detail["attributes"]] == ["dislike"]
    assert detail["open_conflicts"] == 1


@pytest.mark.parametrize("choice", ["É a Marina Lima", "2"])
def test_chat_resolves_ambiguity_in_conversation(auth_client, fake_ollama, choice):
    make_person(auth_client, "Marina Souza")
    chosen = make_person(auth_client, "Marina Lima")
    record(fake_ollama, people=[{"name": "Marina", "likes": ["gatos"]}], relationships=[])
    _, answer, conv_id = send(auth_client, "Marina gosta de gatos")
    assert "Marina Souza" in answer and "Marina Lima" in answer and "Ainda não salvei" in answer
    assert auth_client.get("/api/memories").json()["total"] == 0
    events, answer, _ = send(auth_client, choice, conv_id)
    assert "Atualizei" in answer
    assert events[-1][1]["data_changed"] is True
    detail = auth_client.get(f"/api/people/{chosen['id']}").json()
    assert [a["value"] for a in detail["attributes"]] == ["gatos"]
    assert len(fake_ollama.requests) == 1
    assert len(auth_client.get("/api/people").json()) == 2


def test_pending_registration_is_scoped_to_conversation_and_can_be_cancelled(auth_client, fake_ollama):
    make_person(auth_client, "Marina Souza")
    make_person(auth_client, "Marina Lima")
    record(fake_ollama, people=[{"name": "Marina", "likes": ["gatos"]}], relationships=[])
    _, _, conv_id = send(auth_client, "Marina gosta de gatos")
    send(auth_client, "2")  # Outra conversa não pode confirmar a pendência.
    assert auth_client.get("/api/memories").json()["total"] == 0
    _, answer, _ = send(auth_client, "cancela", conv_id)
    assert "Cancelei" in answer
    assert auth_client.get("/api/ai/extractions").json() == []
    assert auth_client.get("/api/memories").json()["total"] == 0


@pytest.mark.parametrize("message", ["O que sei da Marina Lima?", "Não é a Marina Lima"])
def test_mentioning_a_candidate_does_not_confirm_pending_registration(auth_client, fake_ollama, message):
    make_person(auth_client, "Marina Souza")
    make_person(auth_client, "Marina Lima")
    record(fake_ollama, people=[{"name": "Marina", "likes": ["gatos"]}], relationships=[])
    _, _, conv_id = send(auth_client, "Marina gosta de gatos")
    fake_ollama.queue_json({"intent": "read"})
    events, _, _ = send(auth_client, message, conv_id)
    assert events[-1][1]["data_changed"] is False
    assert auth_client.get("/api/memories").json()["total"] == 0
    assert len(auth_client.get("/api/ai/extractions").json()) == 1


def test_deleting_conversation_discards_its_pending_notes(auth_client, fake_ollama):
    fake_ollama.queue_json({"intent": "clarify", "question": "De quem você está falando?"})
    _, _, conv_id = send(auth_client, "Ela gosta de gatos")
    assert len(auth_client.get("/api/ai/extractions").json()) == 1
    assert auth_client.delete(f"/api/ai/conversations/{conv_id}").status_code == 200
    assert auth_client.get("/api/ai/extractions").json() == []


def test_chat_registers_pronoun_follow_up_without_duplicate_person(auth_client, fake_ollama):
    record(fake_ollama, people=[{"name": "Marina", "likes": ["gatos"]}], relationships=[])
    _, _, conv_id = send(auth_client, "Marina gosta de gatos")
    record(fake_ollama, people=[{"name": "Marina", "likes": ["café"]}], relationships=[])
    _, answer, _ = send(auth_client, "Ela também gosta de café", conv_id)
    assert "Atualizei" in answer
    people = auth_client.get("/api/people").json()
    assert len(people) == 1
    detail = auth_client.get(f"/api/people/{people[0]['id']}").json()
    assert {a["value"] for a in detail["attributes"]} == {"gatos", "café"}
    assert "Marina" in fake_ollama.requests[-1]["messages"][-1]["content"]


def test_chat_asks_missing_name_and_uses_reply_to_save_original_fact(auth_client, fake_ollama):
    fake_ollama.queue_json({"intent": "clarify", "question": "De quem você está falando?"})
    _, answer, conv_id = send(auth_client, "Ela gosta de gatos")
    assert "De quem" in answer
    assert auth_client.get("/api/memories").json()["total"] == 0
    fake_ollama.queue_json({"intent": "record", "use_pending": True,
                            "extraction": marina_output(people=[{"name": "Marina", "likes": ["gatos"]}], relationships=[])})
    _, answer, _ = send(auth_client, "Marina", conv_id)
    assert "Atualizei" in answer
    people = auth_client.get("/api/people").json()
    detail = auth_client.get(f"/api/people/{people[0]['id']}").json()
    assert [a["value"] for a in detail["attributes"]] == ["gatos"]
    assert auth_client.get("/api/ai/extractions").json() == []


@pytest.mark.parametrize("message", ["Marina gosta de gatos?", "Não salve: Marina gosta de gatos", "Oi"])
def test_read_intent_does_not_write_records(auth_client, fake_ollama, message):
    fake_ollama.queue_json({"intent": "read"})
    events, _, _ = send(auth_client, message)
    assert events[-1][1]["data_changed"] is False
    assert auth_client.get("/api/memories").json()["total"] == 0
    assert auth_client.get("/api/people").json() == []


@pytest.mark.parametrize("raw", ['{"intent":"record"}', "invalid", '{"intent":"other"}'])
def test_bad_model_output_never_claims_success(auth_client, fake_ollama, raw):
    fake_ollama.responses.append(raw)
    events, answer, _ = send(auth_client, "Marina gosta de gatos")
    assert events[-1][0] == "error"
    assert "Salvei" not in answer
    assert auth_client.get("/api/memories").json()["total"] == 0
    assert auth_client.get("/api/people").json() == []


def test_chat_drops_invented_names_and_ungrounded_profile_details(auth_client, fake_ollama):
    record(fake_ollama, people=[{"name": "Marina", "occupation": "astrônoma", "relation_to_user": "irmã",
                                 "likes": ["gatos", "esqui"], "birthday_text": "3 de maio",
                                 "gifts": [{"description": "telescópio", "direction": "given"}]},
                                {"name": "Marina Silva"}], relationships=[])
    send(auth_client, "Marina gosta de gatos")
    people = auth_client.get("/api/people").json()
    assert [p["name"] for p in people] == ["Marina"]
    detail = auth_client.get(f"/api/people/{people[0]['id']}").json()
    assert detail["occupation"] is None and detail["birth"] is None
    assert detail["categories"] == [] and detail["gifts"] == []
    assert [a["value"] for a in detail["attributes"]] == ["gatos"]


def test_validation_failure_rolls_back_all_new_records(auth_client, fake_ollama):
    # Mais que o limite de 30 pessoas aceito pelo schema da proposta.
    record(fake_ollama, people=[{"name": f"Pessoa{i}"} for i in range(31)], relationships=[])
    text = "Cadastre " + ", ".join(f"Pessoa{i}" for i in range(31))
    events, answer, _ = send(auth_client, text)
    assert events[-1][0] == "error" and "Salvei" not in answer
    assert auth_client.get("/api/people").json() == []
    assert auth_client.get("/api/memories").json()["total"] == 0
    assert auth_client.get("/api/ai/extractions").json() == []
