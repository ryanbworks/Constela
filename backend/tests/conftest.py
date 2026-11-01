"""Configuração dos testes: banco temporário e um Ollama simulado."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import tempfile

# Precisa vir antes de importar a aplicação: o engine é criado na importação.
_TMP = tempfile.mkdtemp(prefix="segundo-cerebro-testes-")
os.environ["SC_DATA_DIR"] = _TMP
os.environ["SC_AUTO_BACKUP_HOURS"] = "0"
os.environ["SC_SEMANTIC_INDEX_SECONDS"] = "0"
os.environ["SC_REVIEW_CHECK_SECONDS"] = "0"
os.environ["SC_FRONTEND_DIST"] = os.path.join(_TMP, "sem-frontend")
os.environ.pop("SC_DATABASE_URL", None)

import httpx  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.security import login_limiter  # noqa: E402
from app.services import ollama  # noqa: E402
from app.services.text import keywords  # noqa: E402

PASSWORD = "senha-segura-123"

# Sinônimos do "modelo" de embeddings simulado: permitem testar buscas que a
# busca por palavras-chave não encontraria.
FAKE_SYNONYMS = {
    "emprego": "carreira", "profissao": "carreira", "area": "carreira", "trabalho": "carreira",
    "gatos": "gato", "felino": "gato", "felinos": "gato",
    "viagem": "viajar", "viajei": "viajar", "ferias": "viajar",
    "ansioso": "ansiedade", "ansiosa": "ansiedade", "nervoso": "ansiedade",
}


def fake_embedding(text: str, dim: int = 64) -> list[float]:
    """Vetor determinístico: cada palavra (ou seu sinônimo) soma 1 em uma posição."""
    if text.startswith("search_") and ": " in text:
        text = text.split(": ", 1)[1]
    vector = [0.0] * dim
    for word in keywords(text):
        word = FAKE_SYNONYMS.get(word, word)
        vector[int(hashlib.md5(word.encode()).hexdigest(), 16) % dim] += 1.0
    return vector


class FakeOllama:
    """Simula a API do Ollama e registra o que foi enviado ao modelo."""

    def __init__(self) -> None:
        self.requests: list[dict] = []
        self.responses: list[str] = []
        self.stream_chunks: list[str] = ["Resposta ", "simulada."]
        self.available = True
        self.embed_available = True
        self.embed_requests: list[dict] = []

    def queue_json(self, data: dict) -> None:
        self.responses.append(json.dumps(data, ensure_ascii=False))

    def handler(self, request: httpx.Request) -> httpx.Response:
        if not self.available:
            raise httpx.ConnectError("offline", request=request)
        path = request.url.path
        if path == "/api/version":
            return httpx.Response(200, json={"version": "0.0-teste"})
        if path == "/api/tags":
            models = [{"name": "qwen3:4b"}]
            if self.embed_available:
                models.append({"name": "nomic-embed-text:latest"})
            return httpx.Response(200, json={"models": models})
        if path == "/api/embed":
            body = json.loads(request.content)
            self.embed_requests.append(body)
            if not self.embed_available:
                return httpx.Response(404, json={"error": f"model {body['model']} not found"})
            return httpx.Response(200, json={"embeddings": [fake_embedding(t) for t in body["input"]]})
        if path == "/api/chat":
            body = json.loads(request.content)
            self.requests.append(body)
            if body.get("stream"):
                lines = [json.dumps({"message": {"content": c}, "done": False}) for c in self.stream_chunks]
                lines.append(json.dumps({"message": {"content": ""}, "done": True}))
                return httpx.Response(200, content="\n".join(lines).encode())
            default = '{"intent":"read"}' if "intent" in body.get("format", {}).get("properties", {}) else "{}"
            content = self.responses.pop(0) if self.responses else default
            return httpx.Response(200, json={"message": {"content": content}, "done": True})
        return httpx.Response(404, json={"error": "not found"})


@pytest.fixture(scope="session", autouse=True)
def _started_app():
    with TestClient(app):  # executa o lifespan (migrações)
        yield
    engine.dispose()
    shutil.rmtree(_TMP, ignore_errors=True)


@pytest.fixture(autouse=True)
def _clean_state():
    yield
    with engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())
    login_limiter.reset()
    ollama.transport_override = None
    ollama._down_until.clear()
    from app.services import semantic

    semantic._cache.clear()
    semantic.STATE.last_error = None
    from app.config import get_settings

    for folder in (get_settings().photos_dir, get_settings().backups_dir):
        for item in folder.glob("*"):
            item.unlink()


@pytest.fixture
def client() -> TestClient:
    """Cliente sem login, já com o cabeçalho anti-CSRF que o frontend envia."""
    return TestClient(app, headers={"X-SC-CSRF": "1"})


@pytest.fixture
def auth_client(client: TestClient) -> TestClient:
    response = client.post("/api/auth/setup", json={"username": "dono", "password": PASSWORD})
    assert response.status_code == 201, response.text
    return client


@pytest.fixture
def fake_ollama() -> FakeOllama:
    fake = FakeOllama()
    ollama.transport_override = httpx.MockTransport(fake.handler)
    return fake


def make_person(client: TestClient, name: str, **extra) -> dict:
    response = client.post("/api/people", json={"name": name, **extra})
    assert response.status_code == 201, response.text
    return response.json()
