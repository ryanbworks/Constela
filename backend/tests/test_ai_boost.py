"""IA normal + Boost: o Boost atende quando ligado e respondendo; senão, a normal assume."""

import asyncio

import httpx
import pytest

from app.services import ollama
from app.services.ai_settings import AISettings
from tests.conftest import FakeOllama

NORMAL = "http://10.0.0.33:11434"  # homelab, processador
BOOST = "http://10.0.0.5:11434"  # PC com GPU


class TwoHosts:
    """Homelab (normal) e PC (Boost) simulados, cada um com seu Ollama falso."""

    def __init__(self) -> None:
        self.normal = FakeOllama()
        self.boost = FakeOllama()
        self.boost_attempts = 0
        self.boost_online = True
        ollama.transport_override = httpx.MockTransport(self.handler)

    def handler(self, request: httpx.Request) -> httpx.Response:
        if request.url.host == "10.0.0.5":
            self.boost_attempts += 1
            if not self.boost_online:
                raise httpx.ConnectTimeout("sem resposta", request=request)
            return self.boost.handler(request)
        return self.normal.handler(request)


def _settings(**extra) -> dict:
    return {
        "ollama_url": NORMAL, "model": "homelab-qwen:latest", "num_thread": 8, "allow_remote": True,
        "boost_url": BOOST, "boost_model": "qwen3.5:9b", **extra,
    }


@pytest.fixture
def hosts(auth_client) -> TwoHosts:
    response = auth_client.put("/api/ai/settings", json=_settings())
    assert response.status_code == 200, response.text
    return TwoHosts()


def test_boost_answers_when_online_without_cpu_threads(auth_client, hosts):
    hosts.boost.queue_json({"question": "Pelo que você é grato hoje?"})
    assert auth_client.post("/api/journal/prompt/ai").json()["prompt"] == "Pelo que você é grato hoje?"
    sent = hosts.boost.requests[-1]
    assert sent["model"] == "qwen3.5:9b"
    assert "num_thread" not in sent["options"], "limite de threads é ajuste de processador, não de GPU"
    assert hosts.normal.requests == []


def test_normal_takes_over_when_boost_is_off_and_is_remembered(auth_client, hosts):
    hosts.boost_online = False
    hosts.normal.queue_json({"question": "O que você quer lembrar desta semana?"})
    response = auth_client.post("/api/journal/prompt/ai")
    assert response.status_code == 200, response.text
    assert response.json()["prompt"] == "O que você quer lembrar desta semana?"
    sent = hosts.normal.requests[-1]
    assert sent["model"] == "homelab-qwen:latest" and sent["options"]["num_thread"] == 8
    attempts = hosts.boost_attempts

    # Durante um minuto o Boost não é tentado de novo: nada de esperar a conexão a cada pedido.
    hosts.normal.queue_json({"question": "Qual conversa ficou na sua cabeça hoje?"})
    assert auth_client.post("/api/journal/prompt/ai").status_code == 200
    assert hosts.boost_attempts == attempts


def test_boost_switched_off_is_never_called(auth_client, hosts):
    auth_client.put("/api/ai/settings", json=_settings(boost_enabled=False))
    hosts.normal.queue_json({"question": "O que drenou sua energia hoje?"})
    assert auth_client.post("/api/journal/prompt/ai").json()["prompt"] == "O que drenou sua energia hoje?"
    assert hosts.boost.requests == []


def test_normal_when_boost_lacks_the_model(auth_client, hosts):
    def missing(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/chat":
            return httpx.Response(404, json={"error": "model 'qwen3.5:9b' not found"})
        return FakeOllama().handler(request)

    hosts.boost.handler = missing  # type: ignore[method-assign]
    hosts.normal.queue_json({"question": "O que te surpreendeu hoje?"})
    assert auth_client.post("/api/journal/prompt/ai").json()["prompt"] == "O que te surpreendeu hoje?"


def _with_models(handler, *names):
    def wrapped(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": n} for n in names]})
        return handler(request)

    return wrapped


def test_status_says_who_is_answering(auth_client, hosts):
    hosts.normal.handler = _with_models(hosts.normal.handler, "homelab-qwen:latest", "qwen3:1.7b")  # type: ignore[method-assign]
    hosts.boost.handler = _with_models(hosts.boost.handler, "qwen3.5:9b", "qwen3.5:4b")  # type: ignore[method-assign]

    both = auth_client.get("/api/ai/status").json()
    assert both["active"] == "boost" and both["ready"] is True
    assert both["models"] == ["homelab-qwen:latest", "qwen3:1.7b"] and both["boost_models"] == ["qwen3.5:4b", "qwen3.5:9b"]
    assert both["boost_url"] == BOOST and both["boost_model"] == "qwen3.5:9b" and both["boost_enabled"] is True

    hosts.boost_online = False
    pc_off = auth_client.get("/api/ai/status").json()
    assert pc_off["active"] == "normal" and pc_off["boost_available"] is False and pc_off["boost_models"] == []

    auth_client.put("/api/ai/settings", json=_settings(boost_enabled=False))
    hosts.boost_online = True
    switched_off = auth_client.get("/api/ai/status").json()
    assert switched_off["active"] == "normal" and switched_off["boost_enabled"] is False
    assert switched_off["boost_available"] is True, "o estado do Boost aparece mesmo desligado"


def test_only_boost_working_still_counts_as_ready(auth_client, hosts):
    hosts.boost.handler = _with_models(hosts.boost.handler, "qwen3.5:9b")  # type: ignore[method-assign]
    hosts.normal.available = False
    status = auth_client.get("/api/ai/status").json()
    assert status["available"] is False and status["ready"] is True and status["active"] == "boost"


def test_streaming_falls_back_before_the_first_token(hosts):
    hosts.boost_online = False
    hosts.normal.stream_chunks = ["Olá ", "do homelab."]
    client = ollama.get_client(AISettings(**_settings()))

    async def collect() -> str:
        return "".join([piece async for piece in client.chat_stream([{"role": "user", "content": "oi"}])])

    assert asyncio.run(collect()) == "Olá do homelab."
    assert client.active.model == "homelab-qwen:latest" and client.active_kind == "normal"


def test_without_boost_the_error_is_unchanged(hosts):
    hosts.normal.available = False
    client = ollama.get_client(AISettings(ollama_url=NORMAL, model="homelab-qwen:latest", allow_remote=True))
    with pytest.raises(ollama.AIUnavailable):
        asyncio.run(client.chat([{"role": "user", "content": "oi"}]))


def test_boost_settings_validation(auth_client):
    remote = auth_client.put("/api/ai/settings", json={"ollama_url": "http://127.0.0.1:11434", "model": "x", "boost_url": BOOST})
    assert remote.status_code == 422 and "Boost" in remote.text
    cleared = auth_client.put("/api/ai/settings", json={"ollama_url": "http://127.0.0.1:11434", "model": "x", "boost_url": "  ", "boost_model": ""}).json()
    assert cleared["boost_url"] is None and cleared["boost_model"] is None and cleared["boost_enabled"] is True
    bad = auth_client.put("/api/ai/settings", json={"ollama_url": "http://127.0.0.1:11434", "model": "x", "boost_url": "ftp://pc", "allow_remote": True})
    assert bad.status_code == 422
