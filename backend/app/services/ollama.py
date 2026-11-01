"""Cliente assíncrono mínimo para a API local do Ollama."""

from __future__ import annotations

import json
import re
from collections.abc import AsyncIterator
from typing import Any

import httpx

from app.services.ai_settings import AISettings

_THINK_BLOCK = re.compile(r"<think>.*?</think>", re.DOTALL)

# Transporte HTTP alternativo (usado nos testes para simular o Ollama).
transport_override: httpx.AsyncBaseTransport | None = None


def get_client(settings: AISettings) -> "OllamaClient":
    return OllamaClient(settings, transport=transport_override)


class AIError(Exception):
    """Erro genérico ao falar com o modelo."""

    code = "ai_error"
    status_code = 502


class AIUnavailable(AIError):
    code = "ai_unavailable"
    status_code = 503


class ModelNotFound(AIError):
    code = "model_missing"
    status_code = 503


def strip_thinking(text: str) -> str:
    text = _THINK_BLOCK.sub("", text)
    # Bloco aberto sem fechamento (resposta cortada): descarta o raciocínio.
    if "<think>" in text:
        text = text.split("<think>", 1)[0]
    return text.strip()


class _ThinkFilter:
    """Remove ``<think>...</think>`` de um fluxo de tokens, mesmo quebrado entre pedaços."""

    def __init__(self) -> None:
        self.buffer = ""
        self.inside = False

    def feed(self, chunk: str) -> str:
        self.buffer += chunk
        out = []
        while self.buffer:
            if self.inside:
                end = self.buffer.find("</think>")
                if end == -1:
                    self.buffer = self.buffer[-8:]
                    break
                self.buffer = self.buffer[end + len("</think>") :]
                self.inside = False
                continue
            start = self.buffer.find("<think>")
            if start == -1:
                # Mantém um possível começo de tag parcial no buffer.
                partial = max((i for i in range(1, 8) if "<think>".startswith(self.buffer[-i:])), default=0)
                cut = len(self.buffer) - partial
                out.append(self.buffer[:cut])
                self.buffer = self.buffer[cut:]
                break
            out.append(self.buffer[:start])
            self.buffer = self.buffer[start + len("<think>") :]
            self.inside = True
        return "".join(out)

    def flush(self) -> str:
        rest = "" if self.inside else self.buffer
        self.buffer = ""
        return rest


class OllamaClient:
    def __init__(self, settings: AISettings, transport: httpx.AsyncBaseTransport | None = None):
        self.settings = settings
        self._transport = transport

    def _client(self, read_timeout: float | None = None) -> httpx.AsyncClient:
        timeout = httpx.Timeout(connect=3.0, read=read_timeout or self.settings.request_timeout, write=30.0, pool=5.0)
        return httpx.AsyncClient(base_url=self.settings.ollama_url, timeout=timeout, transport=self._transport)

    # ------------------------------------------------------------------ status
    async def status(self) -> dict[str, Any]:
        """Verifica se o Ollama responde e se o modelo configurado está instalado."""
        try:
            async with self._client(read_timeout=5) as client:
                version = (await client.get("/api/version")).json().get("version")
                tags = (await client.get("/api/tags")).json()
        except (httpx.HTTPError, ValueError) as exc:
            return {
                "available": False,
                "model": self.settings.model,
                "model_installed": False,
                "models": [],
                "version": None,
                "error": f"Não foi possível conectar ao Ollama em {self.settings.ollama_url} ({type(exc).__name__}).",
            }
        models = sorted(m.get("name", "") for m in tags.get("models", []))
        wanted = self.settings.model
        installed = wanted in models or f"{wanted}:latest" in models
        return {
            "available": True,
            "model": wanted,
            "model_installed": installed,
            "models": models,
            "version": version,
            "error": None if installed else f"Modelo '{wanted}' não encontrado. Execute: ollama pull {wanted}",
        }

    # -------------------------------------------------------------------- chat
    def _payload(self, messages: list[dict], *, stream: bool, fmt: Any = None, send_think: bool = True) -> dict:
        s = self.settings
        options: dict[str, Any] = {
            "temperature": s.temperature,
            "top_p": s.top_p,
            "num_ctx": s.num_ctx,
            "num_predict": s.num_predict,
        }
        if s.num_thread:
            options["num_thread"] = s.num_thread
        payload: dict[str, Any] = {
            "model": s.model,
            "messages": messages,
            "stream": stream,
            "options": options,
            "keep_alive": s.keep_alive,
        }
        if send_think:
            payload["think"] = s.think
        if fmt is not None:
            payload["format"] = fmt
            # Saída estruturada fica mais estável com temperatura baixa.
            options["temperature"] = min(s.temperature, 0.2)
        return payload

    @staticmethod
    def _raise_for(response: httpx.Response, model: str) -> None:
        if response.status_code < 400:
            return
        try:
            detail = response.json().get("error", response.text)
        except ValueError:
            detail = response.text
        if response.status_code == 404 or "not found" in str(detail).lower():
            raise ModelNotFound(f"Modelo '{model}' não encontrado no Ollama. Execute: ollama pull {model}")
        raise AIError(f"Ollama respondeu com erro {response.status_code}: {detail}")

    @staticmethod
    def _think_unsupported(response: httpx.Response) -> bool:
        return response.status_code == 400 and "think" in response.text.lower()

    async def chat(self, messages: list[dict], fmt: Any = None) -> str:
        """Gera uma resposta completa (sem streaming)."""
        try:
            async with self._client() as client:
                response = await client.post("/api/chat", json=self._payload(messages, stream=False, fmt=fmt))
                if self._think_unsupported(response):
                    response = await client.post(
                        "/api/chat", json=self._payload(messages, stream=False, fmt=fmt, send_think=False)
                    )
                self._raise_for(response, self.settings.model)
                content = response.json().get("message", {}).get("content", "")
        except httpx.ConnectError as exc:
            raise AIUnavailable(f"Ollama indisponível em {self.settings.ollama_url}.") from exc
        except httpx.TimeoutException as exc:
            raise AIError("O modelo demorou demais para responder. Tente um texto menor ou aumente o tempo limite.") from exc
        except httpx.HTTPError as exc:
            raise AIError(f"Falha na comunicação com o Ollama: {exc}") from exc
        return strip_thinking(content)

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        """Vetores semânticos para ``texts`` (endpoint ``/api/embed`` do Ollama)."""
        model = model or self.settings.embed_model
        if not texts:
            return []
        try:
            async with self._client() as client:
                response = await client.post(
                    "/api/embed", json={"model": model, "input": texts, "keep_alive": self.settings.keep_alive}
                )
                self._raise_for(response, model)
                vectors = response.json().get("embeddings")
        except httpx.ConnectError as exc:
            raise AIUnavailable(f"Ollama indisponível em {self.settings.ollama_url}.") from exc
        except httpx.TimeoutException as exc:
            raise AIError("O modelo de embeddings demorou demais para responder.") from exc
        except httpx.HTTPError as exc:
            raise AIError(f"Falha na comunicação com o Ollama: {exc}") from exc
        except ValueError as exc:
            raise AIError("O Ollama devolveu embeddings em formato inválido.") from exc
        if not isinstance(vectors, list) or len(vectors) != len(texts):
            raise AIError("O Ollama devolveu uma quantidade inesperada de embeddings.")
        return vectors

    async def installed_models(self) -> list[str]:
        try:
            async with self._client(read_timeout=5) as client:
                tags = (await client.get("/api/tags")).json()
        except (httpx.HTTPError, ValueError):
            return []
        return sorted(m.get("name", "") for m in tags.get("models", []))

    async def chat_stream(self, messages: list[dict]) -> AsyncIterator[str]:
        """Gera a resposta em pedaços, à medida que o modelo produz os tokens."""
        think_filter = _ThinkFilter()
        try:
            async with self._client() as client:
                for send_think in (True, False):
                    payload = self._payload(messages, stream=True, send_think=send_think)
                    async with client.stream("POST", "/api/chat", json=payload) as response:
                        if response.status_code >= 400:
                            await response.aread()
                            if send_think and self._think_unsupported(response):
                                continue
                            self._raise_for(response, self.settings.model)
                        async for line in response.aiter_lines():
                            if not line.strip():
                                continue
                            data = json.loads(line)
                            if data.get("error"):
                                raise AIError(str(data["error"]))
                            piece = think_filter.feed(data.get("message", {}).get("content", ""))
                            if piece:
                                yield piece
                            if data.get("done"):
                                break
                    break
        except httpx.ConnectError as exc:
            raise AIUnavailable(f"Ollama indisponível em {self.settings.ollama_url}.") from exc
        except httpx.TimeoutException as exc:
            raise AIError("O modelo demorou demais para responder.") from exc
        except httpx.HTTPError as exc:
            raise AIError(f"Falha na comunicação com o Ollama: {exc}") from exc
        rest = think_filter.flush()
        if rest:
            yield rest
