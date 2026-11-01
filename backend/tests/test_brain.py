"""Notas com links [[...]] e backlinks, diário, pergunta do dia e perfil "Eu"."""

from datetime import date, timedelta

from app.services.journal import CURATED_PROMPTS, curated_prompt, streak
from app.services.links import parse_link_names
from tests.conftest import make_person


def add_note(client, title: str, body: str = "", **extra) -> dict:
    response = client.post("/api/notes", json={"title": title, "body": body, **extra})
    assert response.status_code == 201, response.text
    return response.json()


# ------------------------------------------------------------------- links
def test_parse_link_names_dedupes_and_supports_alias():
    text = "Falei com [[Ana Souza]] e [[ana souza|Ana]] sobre [[Projeto X]]. [[ ]] [[a\nb]]"
    assert parse_link_names(text) == ["Ana Souza", "Projeto X"]


def test_note_links_people_by_name_and_nickname(auth_client):
    ana = make_person(auth_client, "Ana Souza", nicknames=["Aninha"])
    bruno = make_person(auth_client, "Bruno")
    note = add_note(auth_client, "Ideias de presente", "Para [[Aninha]]: livro. Perguntar ao [[Bruno]]. Ver [[Carla]].")

    assert {link["name"] for link in note["links"]} == {"Ana Souza", "Bruno"}
    assert note["missing_links"] == ["Carla"]
    assert note["link_targets"]["aninha"]["id"] == ana["id"]
    assert {link["href"] for link in note["links"]} == {f"/pessoas/{ana['id']}", f"/pessoas/{bruno['id']}"}

    backlinks = auth_client.get(f"/api/backlinks/{ana['id']}").json()
    assert len(backlinks) == 1
    assert backlinks[0]["title"] == "Ideias de presente"
    assert backlinks[0]["href"] == f"/notas/{note['id']}"
    assert "[[Aninha]]" in backlinks[0]["snippet"]


def test_editing_note_updates_backlinks(auth_client):
    ana = make_person(auth_client, "Ana")
    note = add_note(auth_client, "Reunião", "Com [[Ana]]")
    assert len(auth_client.get(f"/api/backlinks/{ana['id']}").json()) == 1
    auth_client.patch(f"/api/notes/{note['id']}", json={"body": "Sem ninguém"})
    assert auth_client.get(f"/api/backlinks/{ana['id']}").json() == []


def test_note_to_note_links_and_delete_cleans_up(auth_client):
    base = add_note(auth_client, "Estoicismo", "Controle o que dá para controlar.")
    other = add_note(auth_client, "Leituras", "Relacionado a [[Estoicismo]] e a [[Leituras]] (ignorado: ela mesma).")
    detail = auth_client.get(f"/api/notes/{base['id']}").json()
    assert detail["backlink_count"] == 1
    assert detail["backlinks"][0]["id"] == other["id"]
    assert auth_client.get(f"/api/notes/{other['id']}").json()["links"][0]["id"] == base["id"]

    assert auth_client.delete(f"/api/notes/{base['id']}").status_code == 200
    assert auth_client.get(f"/api/notes/{base['id']}").status_code == 404
    # O link para a nota apagada some; o texto continua, agora como "não encontrado".
    remaining = auth_client.get(f"/api/notes/{other['id']}").json()
    assert remaining["links"] == []
    assert remaining["missing_links"] == ["Estoicismo"]


def test_lookup_for_autocomplete(auth_client):
    make_person(auth_client, "Mariana", nicknames=["Mari"])
    add_note(auth_client, "Marketing pessoal")
    add_note(auth_client, "Ideias")
    names = [item["name"] for item in auth_client.get("/api/entities/lookup", params={"q": "mar"}).json()]
    assert names == ["Mariana", "Marketing pessoal"]
    by_nickname = auth_client.get("/api/entities/lookup", params={"q": "mari"}).json()
    assert by_nickname[0]["type"] == "person"


# ------------------------------------------------------------------- notas
def test_notes_list_filters(auth_client):
    add_note(auth_client, "Livro", "Hábitos atômicos", kind="reference", tags=["Leitura"])
    add_note(auth_client, "App de receitas", "ideia de produto", kind="idea", tags=["leitura", "produto"], pinned=True)
    archived = add_note(auth_client, "Velha", "antiga")
    auth_client.patch(f"/api/notes/{archived['id']}", json={"archived": True})

    page = auth_client.get("/api/notes").json()
    assert page["total"] == 2
    assert page["items"][0]["title"] == "App de receitas", "fixadas primeiro"
    assert auth_client.get("/api/notes", params={"kind": "idea"}).json()["total"] == 1
    assert auth_client.get("/api/notes", params={"tag": "LEITURA"}).json()["total"] == 2
    assert auth_client.get("/api/notes", params={"q": "habitos"}).json()["items"][0]["title"] == "Livro"
    assert auth_client.get("/api/notes", params={"archived": True}).json()["total"] == 1
    tags = auth_client.get("/api/notes/tags").json()
    assert tags[0] == {"tag": "Leitura", "count": 2}


def test_notes_do_not_appear_as_people_or_on_map(auth_client):
    person = make_person(auth_client, "Ana")
    note = add_note(auth_client, "Uma nota")
    auth_client.post("/api/relationships", json={"source_id": person["id"], "target_id": note["id"], "type": "other"})
    assert [p["name"] for p in auth_client.get("/api/people").json()] == ["Ana"]
    graph = auth_client.get("/api/graph").json()
    assert [n["id"] for n in graph["nodes"]] == [person["id"]]
    assert graph["edges"] == []


def test_note_validation(auth_client):
    assert auth_client.post("/api/notes", json={"title": "  "}).status_code == 422
    assert auth_client.post("/api/notes", json={"title": "x", "kind": "outro"}).status_code == 422


# ------------------------------------------------------------------ diário
def test_journal_upsert_one_entry_per_day(auth_client):
    today = date.today().isoformat()
    assert auth_client.get(f"/api/journal/{today}").status_code == 404
    first = auth_client.put(f"/api/journal/{today}", json={"content": "Dia bom", "mood": 4}).json()
    second = auth_client.put(f"/api/journal/{today}", json={"content": "Dia muito bom", "mood": 5, "energy": 3}).json()
    assert first["id"] == second["id"]
    assert second["mood"] == 5 and second["energy"] == 3
    assert auth_client.get("/api/journal").json()["total"] == 1


def test_journal_validation(auth_client):
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    assert auth_client.put(f"/api/journal/{tomorrow}", json={"content": "futuro"}).status_code == 422
    today = date.today().isoformat()
    assert auth_client.put(f"/api/journal/{today}", json={"content": " "}).status_code == 422
    assert auth_client.put(f"/api/journal/{today}", json={"mood": 6}).status_code == 422
    # Só humor, sem texto, é válido.
    assert auth_client.put(f"/api/journal/{today}", json={"mood": 2}).status_code == 200


def test_journal_links_and_backlinks(auth_client):
    ana = make_person(auth_client, "Ana")
    day = (date.today() - timedelta(days=2)).isoformat()
    entry = auth_client.put(f"/api/journal/{day}", json={"content": "Café com [[Ana]], conversa ótima."}).json()
    assert entry["links"][0]["name"] == "Ana"
    backlinks = auth_client.get(f"/api/backlinks/{ana['id']}").json()
    assert backlinks[0]["source_type"] == "journal"
    assert backlinks[0]["href"] == f"/diario?dia={day}"
    auth_client.delete(f"/api/journal/{day}")
    assert auth_client.get(f"/api/backlinks/{ana['id']}").json() == []


def test_journal_stats_and_streak(auth_client):
    today = date.today()
    for offset, mood in ((0, 4), (1, 2), (2, 3), (4, 5)):
        auth_client.put(f"/api/journal/{(today - timedelta(days=offset)).isoformat()}", json={"content": "x", "mood": mood})
    stats = auth_client.get("/api/journal/stats", params={"days": 7}).json()
    assert stats["streak"] == 3
    assert stats["entries"] == 4
    assert stats["mood_avg"] == 3.5
    assert len(stats["series"]) == 7
    assert stats["series"][-1] == {"day": today.isoformat(), "mood": 4, "energy": None, "has_entry": True}


def test_streak_counts_from_yesterday_when_today_is_blank():
    today = date(2026, 3, 1)
    days = {date(2026, 2, 28), date(2026, 2, 27)}
    assert streak(days, today) == 2
    assert streak(set(), today) == 0


def test_curated_prompt_is_stable_and_varies():
    day = date(2026, 5, 10)
    assert curated_prompt(day) == curated_prompt(day)
    week = {curated_prompt(day + timedelta(days=i)) for i in range(7)}
    assert len(week) >= 6
    assert all(p in CURATED_PROMPTS for p in week)


def test_ai_prompt_uses_profile_and_recent_entries(auth_client, fake_ollama):
    auth_client.put("/api/self", json={"values": ["Honestidade"], "growth_areas": ["Paciência"]})
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    auth_client.put(f"/api/journal/{yesterday}", json={"content": "Perdi a paciência no trânsito", "mood": 2})
    fake_ollama.queue_json({"question": "O que ajudaria você a manter a calma amanhã"})
    response = auth_client.post("/api/journal/prompt/ai")
    assert response.status_code == 200, response.text
    assert response.json() == {"prompt": "O que ajudaria você a manter a calma amanhã?", "source": "ai"}
    sent = fake_ollama.requests[-1]["messages"][-1]["content"]
    assert "Honestidade" in sent and "Perdi a paciência" in sent


def test_ai_prompt_rejects_invalid_output(auth_client, fake_ollama):
    fake_ollama.queue_json({"question": "oi"})
    assert auth_client.post("/api/journal/prompt/ai").status_code == 502


# ---------------------------------------------------------------------- eu
def test_self_profile_roundtrip_and_cleanup(auth_client):
    assert auth_client.get("/api/self").json()["values"] == []
    saved = auth_client.put(
        "/api/self", json={"mission": " Viver com calma ", "values": ["Família", "família", " ", "Saúde"], "life_areas": ["Carreira"]}
    ).json()
    assert saved["mission"] == "Viver com calma"
    assert saved["values"] == ["Família", "Saúde"]
    assert auth_client.get("/api/self").json() == saved


# --------------------------------------------------------------- chat e busca
def test_chat_context_includes_notes_journal_and_self(auth_client, fake_ollama):
    add_note(auth_client, "Mudança de carreira", "Quero estudar design de produto")
    auth_client.put("/api/self", json={"values": ["Curiosidade"]})
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    auth_client.put(f"/api/journal/{yesterday}", json={"content": "Me senti cansado depois do trabalho"})

    auth_client.post("/api/ai/chat", json={"message": "O que anotei sobre design?"})
    assert "Quero estudar design de produto" in fake_ollama.requests[-1]["messages"][-1]["content"]

    auth_client.post("/api/ai/chat", json={"message": "Quais são meus valores?"})
    assert "Curiosidade" in fake_ollama.requests[-1]["messages"][-1]["content"]

    auth_client.post("/api/ai/chat", json={"message": "O que escrevi no diário ontem?"})
    assert "Me senti cansado" in fake_ollama.requests[-1]["messages"][-1]["content"]


def test_semantic_index_covers_notes_and_journal(auth_client, fake_ollama):
    note = add_note(auth_client, "Emprego", "Trocar logo")
    auth_client.put(f"/api/journal/{date.today().isoformat()}", json={"content": "Planejando as férias"})
    status = auth_client.post("/api/semantic/reindex?wait=true").json()
    assert status["by_type"]["note"]["indexed"] == 1
    assert status["by_type"]["journal"]["indexed"] == 1
    results = auth_client.get("/api/semantic/search", params={"q": "carreira"}).json()
    assert results[0]["id"] == note["id"] and results[0]["href"] == f"/notas/{note['id']}"
    journal = auth_client.get("/api/semantic/search", params={"q": "viajar", "types": "journal"}).json()
    assert journal[0]["type"] == "journal"


def test_export_includes_new_modules(auth_client):
    add_note(auth_client, "Nota exportada", "conteúdo")
    auth_client.put(f"/api/journal/{date.today().isoformat()}", json={"content": "entrada"})
    auth_client.put("/api/self", json={"mission": "Missão"})
    data = auth_client.get("/api/export").json()
    assert data["notes"][0]["title"] == "Nota exportada"
    assert data["journal"][0]["content"] == "entrada"
    assert data["self_profile"]["mission"] == "Missão"
