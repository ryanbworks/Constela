"""IA principal + reserva: a reserva atende quando a principal não responde ou não tem o modelo."""

import asyncio

import httpx
import pytest

from app.services import ollama
from app.services.ai_settings import AISettings
from tests.conftest import FakeOllama

PRIMARY = "http://10.0.0.5:11434"
BACKUP = "http://10.0.0.33:11434"


class TwoHosts:
    """Principal e reserva simuladas, cada uma com seu Ollama falso."""

    def __init__(self) -> None:
        self.primary = FakeOllama()
        self.backup = FakeOllama()
        self.primary_attempts = 0
        self.primary_online = True
        ollama.transport_override = httpx.MockTransport(self.handler)

    def handler(self, request: httpx.Request) -> httpx.Response:
        if request.url.host == "10.0.0.5":
            self.primary_attempts += 1
            if not self.primary_online:
                raise httpx.ConnectTimeout("sem resposta", request=request)
            return self.primary.handler(request)
        return self.backup.handler(request)


@pytest.fixture
def hosts(auth_client) -> TwoHosts:
    response = auth_client.put("/api/ai/settings", json={
        "ollama_url": PRIMARY, "model": "qwen3.5:9b", "allow_remote": True,
        "fallback_url": BACKUP, "fallback_model": "homelab-qwen:latest",
    })
    assert response.status_code == 200, response.text
    return TwoHosts()


def test_backup_answers_when_primary_is_off_and_is_remembered(auth_client, hosts):
    hosts.primary_online = False
    hosts.backup.queue_json({"question": "O que você quer lembrar desta semana?"})
    response = auth_client.post("/api/journal/prompt/ai")
    assert response.status_code == 200, response.text
    assert response.json()["prompt"] == "O que você quer lembrar desta semana?"
    assert hosts.backup.requests[-1]["model"] == "homelab-qwen:latest"
    attempts = hosts.primary_attempts

    # Durante um minuto a principal não é tentada de novo: nada de esperar a conexão a cada pedido.
    hosts.backup.queue_json({"question": "Qual conversa ficou na sua cabeça hoje?"})
    assert auth_client.post("/api/journal/prompt/ai").status_code == 200
    assert hosts.primary_attempts == attempts


def test_primary_is_used_when_online(auth_client, hosts):
    hosts.primary.queue_json({"question": "Pelo que você é grato hoje?"})
    assert auth_client.post("/api/journal/prompt/ai").json()["prompt"] == "Pelo que você é grato hoje?"
    assert hosts.primary.requests[-1]["model"] == "qwen3.5:9b"
    assert hosts.backup.requests == []


def test_backup_when_primary_lacks_the_model(auth_client, hosts):
    def missing(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/chat":
            return httpx.Response(404, json={"error": "model 'qwen3.5:9b' not found"})
        return FakeOllama().handler(request)

    hosts.primary.handler = missing  # type: ignore[method-assign]
    hosts.backup.queue_json({"question": "O que te surpreendeu hoje?"})
    assert auth_client.post("/api/journal/prompt/ai").json()["prompt"] == "O que te surpreendeu hoje?"


def test_status_reports_which_ai_is_answering(auth_client, hosts):
    online = auth_client.get("/api/ai/status").json()
    assert online["ollama_url"] == PRIMARY and online["fallback_url"] == BACKUP
    assert online["fallback_available"] is True and online["using_fallback"] is False

    hosts.primary_online = False
    offline = auth_client.get("/api/ai/status").json()
    assert offline["available"] is False and offline["using_fallback"] is False, "modelo da reserva não está instalado no falso"

    hosts.backup.handler = _with_model(hosts.backup.handler, "homelab-qwen:latest")  # type: ignore[method-assign]
    assert auth_client.get("/api/ai/status").json()["using_fallback"] is True


def _with_model(handler, name):
    def wrapped(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": name}]})
        return handler(request)

    return wrapped


def test_streaming_falls_back_before_the_first_token(hosts):
    hosts.primary_online = False
    hosts.backup.stream_chunks = ["Olá ", "da reserva."]
    settings = AISettings(ollama_url=PRIMARY, model="qwen3.5:9b", allow_remote=True, fallback_url=BACKUP, fallback_model="homelab-qwen:latest")
    client = ollama.get_client(settings)

    async def collect() -> str:
        return "".join([piece async for piece in client.chat_stream([{"role": "user", "content": "oi"}])])

    assert asyncio.run(collect()) == "Olá da reserva."
    assert client.active.model == "homelab-qwen:latest"


def test_without_backup_the_error_is_unchanged(hosts):
    hosts.primary_online = False
    client = ollama.get_client(AISettings(ollama_url=PRIMARY, model="qwen3.5:9b", allow_remote=True))
    with pytest.raises(ollama.AIUnavailable):
        asyncio.run(client.chat([{"role": "user", "content": "oi"}]))


def test_backup_settings_validation(auth_client):
    remote = auth_client.put("/api/ai/settings", json={"ollama_url": "http://127.0.0.1:11434", "model": "x", "fallback_url": BACKUP})
    assert remote.status_code == 422 and "reserva" in remote.text
    cleared = auth_client.put("/api/ai/settings", json={"ollama_url": "http://127.0.0.1:11434", "model": "x", "fallback_url": "  ", "fallback_model": ""}).json()
    assert cleared["fallback_url"] is None and cleared["fallback_model"] is None
    bad = auth_client.put("/api/ai/settings", json={"ollama_url": "http://127.0.0.1:11434", "model": "x", "fallback_url": "ftp://homelab", "allow_remote": True})
    assert bad.status_code == 422
