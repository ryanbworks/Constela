from tests.conftest import make_person

TEXT = "É minha amiga da faculdade, a Mari. Trabalha com design, gosta de café e animes, é intolerante à lactose e parece gostar de mim. Faz aniversário dia 3 de maio."


def output():
    return {"nicknames": ["Mari"], "relation_to_user": "amiga",
                        "occupation": "design", "description": "Amiga da faculdade que trabalha com design.",
                        "birthday_text": "3 de maio", "likes": ["café", "animes"], "interests": ["animes"],
                        "traits": ["intolerante à lactose", "parece gostar de mim"], "other_people": []}


def test_organization_is_a_draft_and_does_not_write_anything(auth_client, fake_ollama):
    fake_ollama.queue_json(output())
    response = auth_client.post("/api/ai/organize-person", json={"name": "Marina", "text": TEXT})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["occupation"] == "design" and result["nicknames"] == ["Mari"]
    assert result["birth"] == {"day": 3, "month": 5, "year": None}
    assert result["categories"] == ["Amigos"]
    assert {(a["kind"], a["value"], a["status"]) for a in result["attributes"]} == {
        ("like", "café", "confirmed"), ("like", "animes", "confirmed"),
        ("care", "intolerante à lactose", "confirmed"), ("other", "parece gostar de mim", "interpretation"),
    }
    assert auth_client.get("/api/people").json() == []
    assert auth_client.get("/api/memories").json()["total"] == 0
    assert auth_client.get("/api/ai/extractions?status=all").json() == []
    prompt = fake_ollama.requests[0]["messages"]
    assert "formulário de pessoa" in prompt[0]["content"] and "Marina" in prompt[1]["content"]


def test_draft_attributes_can_be_saved_together_with_new_person(auth_client, fake_ollama):
    fake_ollama.queue_json(output())
    draft = auth_client.post("/api/ai/organize-person", json={"name": "Marina", "text": TEXT}).json()
    body = {key: value for key, value in draft.items() if key != "warnings"}
    response = auth_client.post("/api/people", json={"name": "Marina", **body, "notes": TEXT})
    assert response.status_code == 201, response.text
    assert len(response.json()["attributes"]) == 4
    assert response.json()["notes"] == TEXT
    assert auth_client.get("/api/memories").json()["total"] == 0


def test_edit_adds_attributes_without_replacing_existing_ones_and_detects_conflict(auth_client):
    person = make_person(auth_client, "Marina", attributes=[{"kind": "dislike", "value": "café"}, {"kind": "like", "value": "gatos"}])
    response = auth_client.patch(f"/api/people/{person['id']}", json={"occupation": "designer", "attributes": [
        {"kind": "like", "value": "animes"}, {"kind": "like", "value": "café"},
        {"kind": "other", "value": "parece gostar de mim", "status": "interpretation"},
    ]})
    assert response.status_code == 200, response.text
    saved = response.json()
    assert len(saved["attributes"]) == 4
    assert saved["occupation"] == "designer" and saved["open_conflicts"] == 1
    assert not any(a["kind"] == "like" and a["value"] == "café" for a in saved["attributes"])
    assert auth_client.get("/api/memories").json()["total"] == 0


def test_other_people_and_unsupported_values_are_not_applied_to_target(auth_client, fake_ollama):
    data = output()
    data["likes"].append("astronomia")
    data["other_people"].append("Lucas")
    fake_ollama.queue_json(data)
    result = auth_client.post("/api/ai/organize-person", json={"name": "Marina", "text": TEXT + " Ela conhece Lucas."}).json()
    assert not any(a["value"] in ("astronomia", "futebol") for a in result["attributes"])
    assert any("Outras pessoas" in warning for warning in result["warnings"])
    assert auth_client.get("/api/people").json() == []


def test_organization_errors_do_not_create_records(auth_client, fake_ollama):
    fake_ollama.available = False
    response = auth_client.post("/api/ai/organize-person", json={"name": "Marina", "text": TEXT})
    assert response.status_code == 503
    assert auth_client.get("/api/ai/extractions?status=all").json() == []


def test_organization_requires_authentication(client):
    assert client.post("/api/ai/organize-person", json={"name": "Marina", "text": TEXT}).status_code == 401


def test_invalid_model_output_is_an_error_without_persisting_draft(auth_client, fake_ollama):
    fake_ollama.responses.append("")
    response = auth_client.post("/api/ai/organize-person", json={"name": "Marina", "text": TEXT})
    assert response.status_code == 502
    assert "texto não foi alterado" in response.json()["detail"]["message"]
    assert auth_client.get("/api/people").json() == []
    assert auth_client.get("/api/ai/extractions?status=all").json() == []
