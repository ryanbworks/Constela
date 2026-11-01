"""Busca semântica: indexação incremental, busca por significado, relacionados e chat."""

from app.database import SessionLocal
from app.models import Embedding
from tests.conftest import make_person


def reindex(client) -> dict:
    response = client.post("/api/semantic/reindex?wait=true")
    assert response.status_code == 200, response.text
    return response.json()


def add_memory(client, content: str, person_ids: list[str] | None = None) -> dict:
    response = client.post("/api/memories", json={"content": content, "person_ids": person_ids or []})
    assert response.status_code == 201, response.text
    return response.json()


def embedding_count() -> int:
    with SessionLocal() as db:
        return db.query(Embedding).count()


def test_reindex_is_incremental(auth_client, fake_ollama):
    ana = make_person(auth_client, "Ana", occupation="Engenheira")
    memory = add_memory(auth_client, "Quero mudar de emprego no ano que vem", [ana["id"]])

    status = reindex(auth_client)
    assert status["model_installed"] is True
    assert status["by_type"]["memory"] == {"label": "Memória", "indexed": 1, "total": 1}
    assert status["by_type"]["person"]["indexed"] == 1
    assert len(fake_ollama.embed_requests) == 1
    # Documentos do nomic-embed recebem o prefixo de tarefa.
    assert all(t.startswith("search_document: ") for t in fake_ollama.embed_requests[0]["input"])

    reindex(auth_client)
    assert len(fake_ollama.embed_requests) == 1, "nada mudou: não deve chamar o modelo de novo"

    auth_client.patch(f"/api/memories/{memory['id']}", json={"content": "Quero mudar de profissão"})
    reindex(auth_client)
    assert fake_ollama.embed_requests[-1]["input"] == ["search_document: Sobre Ana. Quero mudar de profissão"]


def test_semantic_search_finds_what_keywords_miss(auth_client, fake_ollama):
    target = add_memory(auth_client, "Estou pensando em trocar de emprego")
    add_memory(auth_client, "Comprei pão na padaria")
    reindex(auth_client)

    # A busca por palavras-chave não acha: nenhuma palavra em comum.
    assert auth_client.get("/api/search", params={"q": "carreira"}).json()["memories"] == []

    results = auth_client.get("/api/semantic/search", params={"q": "carreira"}).json()
    assert [r["id"] for r in results] == [target["id"]]
    assert results[0]["type"] == "memory"
    assert results[0]["href"] == f"/memorias?abrir={target['id']}"
    assert fake_ollama.embed_requests[-1]["input"] == ["search_query: carreira"]


def test_type_filter_and_threshold(auth_client, fake_ollama):
    make_person(auth_client, "Bruno", description="Adora gatos")
    add_memory(auth_client, "Adotei um felino")
    reindex(auth_client)
    only_people = auth_client.get("/api/semantic/search", params={"q": "gato", "types": "person"}).json()
    assert [r["type"] for r in only_people] == ["person"]
    assert auth_client.get("/api/semantic/search", params={"q": "astronomia"}).json() == []


def test_delete_removes_vector_immediately(auth_client, fake_ollama):
    memory = add_memory(auth_client, "Viagem para a praia")
    reindex(auth_client)
    assert embedding_count() == 1
    assert auth_client.delete(f"/api/memories/{memory['id']}").status_code == 200
    assert embedding_count() == 0


def test_related_uses_stored_vectors(auth_client, fake_ollama):
    first = add_memory(auth_client, "Fiquei ansioso antes da entrevista")
    second = add_memory(auth_client, "Senti ansiedade na entrevista")
    add_memory(auth_client, "Plantei tomates")
    reindex(auth_client)
    calls = len(fake_ollama.embed_requests)

    related = auth_client.get("/api/semantic/related", params={"type": "memory", "id": first["id"]}).json()
    assert [r["id"] for r in related] == [second["id"]]
    assert len(fake_ollama.embed_requests) == calls, "relacionados não chamam o modelo"
    assert auth_client.get("/api/semantic/related", params={"type": "xpto", "id": "1"}).status_code == 404


def test_chat_receives_semantic_facts(auth_client, fake_ollama):
    add_memory(auth_client, "Quero mudar de emprego")
    reindex(auth_client)
    response = auth_client.post("/api/ai/chat", json={"message": "E sobre carreira?"})
    assert response.status_code == 200
    sent = fake_ollama.requests[-1]["messages"][-1]["content"]
    assert "Quero mudar de emprego" in sent


def test_works_without_embedding_model(auth_client, fake_ollama):
    fake_ollama.embed_available = False
    add_memory(auth_client, "Viagem para a serra")
    status = reindex(auth_client)
    assert status["model_installed"] is False
    assert "não encontrado" in status["last_error"]
    assert status["indexed"] == 0
    assert auth_client.get("/api/semantic/search", params={"q": "viajar"}).json() == []
    # O chat continua respondendo normalmente.
    assert auth_client.post("/api/ai/chat", json={"message": "Oi"}).status_code == 200


def test_disabled_semantic_search(auth_client, fake_ollama):
    settings = auth_client.get("/api/ai/settings").json()
    assert settings["embed_model"] == "nomic-embed-text"
    auth_client.put("/api/ai/settings", json={**settings, "semantic_enabled": False})
    assert auth_client.post("/api/semantic/reindex?wait=true").status_code == 409
    assert auth_client.get("/api/semantic/search", params={"q": "teste"}).json() == []


def test_rebuild_recreates_vectors(auth_client, fake_ollama):
    add_memory(auth_client, "Primeira memória")
    reindex(auth_client)
    response = auth_client.post("/api/semantic/reindex?wait=true&rebuild=true")
    assert response.json()["indexed"] == 1
    assert len(fake_ollama.embed_requests) == 2
