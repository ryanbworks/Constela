"""Caixa de entrada: captura, compartilhamento, sugestão da IA e conversões."""

from datetime import date

from app.services.inbox import split_shared
from tests.conftest import make_person


def add(client, **body) -> dict:
    response = client.post("/api/inbox", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def test_capture_and_count(auth_client):
    assert auth_client.post("/api/inbox", json={"content": "  "}).status_code == 422
    add(auth_client, content="Ligar para o dentista")
    add(auth_client, url="https://exemplo.com/artigo")
    assert auth_client.get("/api/inbox/count").json() == {"open": 2}
    items = auth_client.get("/api/inbox").json()
    assert [i["content"] for i in items] == ["", "Ligar para o dentista"], "mais recentes primeiro"


def test_split_shared_extracts_url_from_text():
    assert split_shared("Artigo legal", "Veja isto https://site.com/a.", None) == ("Veja isto", "Artigo legal", "https://site.com/a")
    assert split_shared("Vídeo", "https://youtu.be/x", None) == ("Vídeo", "Vídeo", "https://youtu.be/x")
    assert split_shared(None, "só texto", None) == ("só texto", None, None)


def test_share_source_normalizes_payload(auth_client):
    item = add(auth_client, source="share", title="Receita", content="https://receitas.com/bolo")
    assert item["url"] == "https://receitas.com/bolo"
    assert item["content"] == "Receita"
    assert item["source"] == "share"


def test_convert_to_note_kinds(auth_client):
    item = add(auth_client, content="Livro: Hábitos Atômicos\nRecomendado pela [[Ana]]", url="https://livro.com")
    make_person(auth_client, "Ana")
    response = auth_client.post(f"/api/inbox/{item['id']}/convert", json={"type": "reference", "tags": ["leitura"]})
    assert response.status_code == 200, response.text
    converted = response.json()
    assert converted["status"] == "processed" and converted["processed_type"] == "note"

    note = auth_client.get(f"/api/notes/{converted['processed_id']}").json()
    assert note["title"] == "Livro: Hábitos Atômicos"
    assert note["kind"] == "reference"
    assert note["source_url"] == "https://livro.com"
    assert note["tags"] == ["leitura"]
    assert note["links"][0]["name"] == "Ana"
    assert auth_client.get("/api/inbox/count").json() == {"open": 0}
    # Converter de novo não duplica.
    assert auth_client.post(f"/api/inbox/{item['id']}/convert", json={"type": "note"}).status_code == 409


def test_convert_to_journal_appends_to_today(auth_client):
    today = date.today().isoformat()
    auth_client.put(f"/api/journal/{today}", json={"content": "Manhã tranquila.", "mood": 4})
    item = add(auth_client, content="À tarde fiquei ansioso com o prazo.")
    converted = auth_client.post(f"/api/inbox/{item['id']}/convert", json={"type": "journal"}).json()
    entry = auth_client.get(f"/api/journal/{today}").json()
    assert converted["processed_id"] == entry["id"]
    assert entry["content"] == "Manhã tranquila.\n\nÀ tarde fiquei ansioso com o prazo."
    assert entry["mood"] == 4, "humor existente é preservado"


def test_unknown_destination(auth_client):
    item = add(auth_client, content="x")
    assert auth_client.post(f"/api/inbox/{item['id']}/convert", json={"type": "xpto"}).status_code == 422


def test_mark_processed_reopen_and_discard(auth_client):
    item = add(auth_client, content="Marina adora orquídeas")
    done = auth_client.post(f"/api/inbox/{item['id']}/processed", json={"type": "memory", "ref_id": None}).json()
    assert done["processed_type"] == "memory"
    assert auth_client.get("/api/inbox", params={"status": "processed"}).json()[0]["id"] == item["id"]
    assert auth_client.post(f"/api/inbox/{item['id']}/reopen").json()["status"] == "open"
    assert auth_client.delete(f"/api/inbox/{item['id']}").status_code == 200
    assert auth_client.get("/api/inbox").json() == []


def test_ai_suggestion_is_validated(auth_client, fake_ollama):
    make_person(auth_client, "Marina")
    item = add(auth_client, content="Marina adora orquídeas brancas")
    fake_ollama.queue_json({"type": "memory", "title": "Marina e orquídeas", "tags": ["#Plantas", "plantas", "presente"], "reason": "Fato sobre uma pessoa."})
    response = auth_client.post(f"/api/inbox/{item['id']}/suggest")
    assert response.status_code == 200, response.text
    suggestion = response.json()["suggestion"]
    assert suggestion["type"] == "memory"
    assert suggestion["tags"] == ["plantas", "presente"]
    assert suggestion["people"][0]["name"] == "Marina"
    sent = fake_ollama.requests[-1]
    assert "<item>" in sent["messages"][-1]["content"]
    assert "memory" in sent["format"]["properties"]["type"]["enum"]
    # Sugerir não converte nada.
    assert auth_client.get("/api/inbox/count").json() == {"open": 1}


def test_ai_suggestion_invalid_type(auth_client, fake_ollama):
    item = add(auth_client, content="algo")
    fake_ollama.queue_json({"type": "planeta"})
    assert auth_client.post(f"/api/inbox/{item['id']}/suggest").status_code == 502
