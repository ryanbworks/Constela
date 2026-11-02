"""Cliente assíncrono mínimo para a API do Ollama: IA normal e, opcionalmente, o Boost."""

from __future__ import annotations

import json
import re
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Any, TypeVar

import httpx

from app.services.ai_settings import AISettings

T = TypeVar("T")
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


# ---------------------------------------------------------------- normal e boost
# Endereço → instante (monotônico) até o qual o Boost é considerado fora do ar.
# Evita esperar o tempo de conexão a cada chamada enquanto o PC do Boost está desligado.
_down_until: dict[str, float] = {}
DOWN_SECONDS = 60.0


def _is_down(url: str) -> bool:
    return _down_until.get(url, 0.0) > time.monotonic()


def _mark_down(url: str) -> None:
    _down_until[url] = time.monotonic() + DOWN_SECONDS


def _mark_up(url: str) -> None:
    _down_until.pop(url, None)


def boost_settings(settings: AISettings, *, include_disabled: bool = False) -> AISettings | None:
    """Configuração do Boost (mesmos parâmetros, outro endereço e modelo; sem limite de threads,
    que é um ajuste de processador e não vale para GPU)."""
    if not settings.boost_url or not (settings.boost_enabled or include_disabled):
        return None
    return settings.model_copy(
        update={"ollama_url": settings.boost_url, "model": settings.boost_model or settings.model, "num_thread": None, "boost_url": None, "boost_model": None}
    )


def _unavailable(s: AISettings, exc: httpx.HTTPError) -> AIUnavailable:
    detail = " (sem resposta ao conectar)" if isinstance(exc, httpx.ConnectTimeout) else ""
    return AIUnavailable(f"Ollama indisponível em {s.ollama_url}{detail}.")


class OllamaClient:
    """Fala com o Boost (se ligado) e, quando ele não responde, com a IA normal.

    A IA normal assume quando o Boost **não responde** (PC desligado, fora da rede) ou não
    tem o modelo. Erros no meio de uma resposta, como tempo esgotado, não trocam de IA.
    """

    def __init__(self, settings: AISettings, transport: httpx.AsyncBaseTransport | None = None):
        self.settings = settings
        self.boost = boost_settings(settings)
        # Qual configuração atendeu a última chamada (útil para registrar o modelo usado).
        self.active = settings
        self._transport = transport
        # Números da última geração, como o Ollama informa (tempo de carga, tokens, velocidade).
        self.last_stats: dict[str, Any] | None = None

    @property
    def active_kind(self) -> str:
        return "boost" if self.boost is not None and self.active is self.boost else "normal"

    @property
    def active_model(self) -> str:
        return self.active.model

    @staticmethod
    def _stats(data: dict) -> dict[str, Any]:
        """Converte os contadores do Ollama (nanossegundos) em milissegundos e tokens por segundo."""
        def ms(key: str) -> int | None:
            value = data.get(key)
            return round(value / 1e6) if isinstance(value, (int, float)) else None

        tokens = data.get("eval_count") if isinstance(data.get("eval_count"), int) else None
        eval_ms = ms("eval_duration")
        return {
            "load_ms": ms("load_duration"),
            "prompt_tokens": data.get("prompt_eval_count") if isinstance(data.get("prompt_eval_count"), int) else None,
            "prompt_ms": ms("prompt_eval_duration"),
            "tokens": tokens,
            "eval_ms": eval_ms,
            "tokens_per_s": round(tokens / (eval_ms / 1000), 1) if tokens and eval_ms else None,
        }

    # ------------------------------------------------------- preparo e aquecimento
    async def probe(self) -> tuple[str, str, bool | None]:
        """Descobre qual IA vai atender e se o modelo já está carregado na memória.

        Usa ``/api/ps`` (resposta imediata). Devolve ``(tipo, modelo, carregado)``; ``carregado``
        é ``None`` quando o servidor não informa. Uma IA que não conecta fica marcada como fora
        do ar, e a chamada seguinte vai direto para a outra.
        """
        candidates = self._candidates()
        for index, s in enumerate(candidates):
            try:
                async with self._client(s, read_timeout=4) as client:
                    response = await client.get("/api/ps")
            except (httpx.ConnectError, httpx.ConnectTimeout):
                self._failed(s)
                if index == len(candidates) - 1:
                    raise _unavailable(s, httpx.ConnectError("")) from None
                continue
            except httpx.HTTPError:
                loaded = None
            else:
                loaded = None
                if response.status_code == 200:
                    try:
                        names = {m.get("name") for m in response.json().get("models", [])}
                    except ValueError:
                        names = set()
                    loaded = s.model in names or f"{s.model}:latest" in names
            self.active = s
            return self.active_kind, s.model, loaded
        raise AssertionError("sem candidatos")  # pragma: no cover

    async def warmup(self) -> bool:
        """Carrega o modelo na memória sem gerar texto. Devolve ``True`` se precisou carregar."""
        kind, model, loaded = await self.probe()
        if loaded:
            return False
        s = self.active
        payload = {"model": s.model, "messages": [], "keep_alive": s.keep_alive,
                   # O mesmo contexto das conversas: outro tamanho obrigaria a recarregar.
                   "options": {"num_ctx": s.num_ctx, **({"num_thread": s.num_thread} if s.num_thread else {})}}
        try:
            async with self._client(s) as client:
                response = await client.post("/api/chat", json=payload)
                self._raise_for(response, s.model)
        except httpx.HTTPError as exc:
            raise AIError(f"Não consegui carregar o modelo {model}: {exc}") from exc
        return True

    def _client(self, s: AISettings, read_timeout: float | None = None) -> httpx.AsyncClient:
        timeout = httpx.Timeout(connect=3.0, read=read_timeout or s.request_timeout, write=30.0, pool=5.0)
        return httpx.AsyncClient(base_url=s.ollama_url, timeout=timeout, transport=self._transport)

    def _candidates(self) -> list[AISettings]:
        if self.boost is None:
            return [self.settings]
        if _is_down(self.boost.ollama_url):
            # Boost caiu há pouco: vai direto à normal, mas tenta o Boost se a normal falhar.
            return [self.settings, self.boost]
        return [self.boost, self.settings]

    def _succeeded(self, s: AISettings) -> None:
        self.active = s
        if s is self.boost:
            _mark_up(s.ollama_url)

    def _failed(self, s: AISettings) -> None:
        if s is self.boost:
            _mark_down(s.ollama_url)

    async def _run(self, op: Callable[[AISettings], Awaitable[T]]) -> T:
        candidates = self._candidates()
        for index, s in enumerate(candidates):
            try:
                result = await op(s)
            except (AIUnavailable, ModelNotFound):
                self._failed(s)
                if index == len(candidates) - 1:
                    raise
                continue
            self._succeeded(s)
            return result
        raise AssertionError("sem candidatos")  # pragma: no cover

    # ------------------------------------------------------------------ status
    async def _status_of(self, s: AISettings) -> dict[str, Any]:
        try:
            async with self._client(s, read_timeout=5) as client:
                version = (await client.get("/api/version")).json().get("version")
                tags = (await client.get("/api/tags")).json()
        except (httpx.HTTPError, ValueError) as exc:
            return {
                "available": False,
                "model": s.model,
                "model_installed": False,
                "models": [],
                "version": None,
                "error": f"Não foi possível conectar ao Ollama em {s.ollama_url} ({type(exc).__name__}).",
            }
        models = sorted(m.get("name", "") for m in tags.get("models", []))
        installed = s.model in models or f"{s.model}:latest" in models
        return {
            "available": True,
            "model": s.model,
            "model_installed": installed,
            "models": models,
            "version": version,
            "error": None if installed else f"Modelo '{s.model}' não encontrado. Execute: ollama pull {s.model}",
        }

    async def status(self) -> dict[str, Any]:
        """Estado da IA normal e do Boost, e qual dos dois atende agora."""
        info = await self._status_of(self.settings)
        normal_ok = info["available"] and info["model_installed"]
        boost = boost_settings(self.settings, include_disabled=True)
        info.update(
            boost_url=None, boost_model=None, boost_enabled=self.settings.boost_enabled, boost_available=None,
            boost_model_installed=None, boost_models=[], boost_error=None,
        )
        boost_ok = False
        if boost is not None:
            state = await self._status_of(boost)
            boost_ok = state["available"] and state["model_installed"]
            info.update(
                boost_url=boost.ollama_url, boost_model=boost.model, boost_available=state["available"],
                boost_model_installed=state["model_installed"], boost_models=state["models"], boost_error=state["error"],
            )
        use_boost = boost_ok and self.settings.boost_enabled
        info["active"] = "boost" if use_boost else "normal" if normal_ok else None
        info["ready"] = bool(use_boost or normal_ok)
        return info

    # -------------------------------------------------------------------- chat
    @staticmethod
    def _payload(s: AISettings, messages: list[dict], *, stream: bool, fmt: Any = None, send_think: bool = True) -> dict:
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
        return await self._run(lambda s: self._chat(s, messages, fmt))

    async def _chat(self, s: AISettings, messages: list[dict], fmt: Any) -> str:
        try:
            async with self._client(s) as client:
                response = await client.post("/api/chat", json=self._payload(s, messages, stream=False, fmt=fmt))
                if self._think_unsupported(response):
                    response = await client.post("/api/chat", json=self._payload(s, messages, stream=False, fmt=fmt, send_think=False))
                self._raise_for(response, s.model)
                data = response.json()
                content = data.get("message", {}).get("content", "")
                self.last_stats = self._stats(data)
        except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
            raise _unavailable(s, exc) from exc
        except httpx.TimeoutException as exc:
            raise AIError("O modelo demorou demais para responder. Tente um texto menor ou aumente o tempo limite.") from exc
        except httpx.HTTPError as exc:
            raise AIError(f"Falha na comunicação com o Ollama: {exc}") from exc
        return strip_thinking(content)

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        """Vetores semânticos para ``texts`` (endpoint ``/api/embed`` do Ollama)."""
        if not texts:
            return []
        return await self._run(lambda s: self._embed(s, texts, model or s.embed_model))

    async def _embed(self, s: AISettings, texts: list[str], model: str) -> list[list[float]]:
        try:
            async with self._client(s) as client:
                response = await client.post("/api/embed", json={"model": model, "input": texts, "keep_alive": s.keep_alive})
                self._raise_for(response, model)
                vectors = response.json().get("embeddings")
        except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
            raise _unavailable(s, exc) from exc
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
        """Modelos da IA que vai atender agora (a principal, ou a reserva se a principal estiver fora)."""
        for s in self._candidates():
            try:
                async with self._client(s, read_timeout=5) as client:
                    tags = (await client.get("/api/tags")).json()
            except (httpx.HTTPError, ValueError):
                continue
            return sorted(m.get("name", "") for m in tags.get("models", []))
        return []

    async def chat_stream(self, messages: list[dict], **options: Any) -> AsyncIterator[str]:
        """Gera a resposta em pedaços de texto (sem o raciocínio)."""
        async for kind, value in self.stream_events(messages, **options):
            if kind == "token":
                yield value

    async def stream_events(self, messages: list[dict], **options: Any) -> AsyncIterator[tuple[str, Any]]:
        """Gera ``("thinking", texto)``, ``("token", texto)`` e, no fim, ``("stats", dict)``.

        A outra IA só entra se a primeira falhar antes de qualquer evento. ``options`` sobrepõe
        opções do modelo nesta chamada (ex.: ``num_predict`` menor para conversa curta).
        """
        candidates = self._candidates()
        for index, s in enumerate(candidates):
            started = False
            try:
                async for event in self._stream(s, messages, options):
                    if not started:
                        started = True
                        self._succeeded(s)
                    yield event
                return
            except (AIUnavailable, ModelNotFound):
                self._failed(s)
                if started or index == len(candidates) - 1:
                    raise

    async def _stream(self, s: AISettings, messages: list[dict], overrides: dict | None = None) -> AsyncIterator[tuple[str, Any]]:
        think_filter = _ThinkFilter()
        self.last_stats = None
        try:
            async with self._client(s) as client:
                for send_think in (True, False):
                    payload = self._payload(s, messages, stream=True, send_think=send_think)
                    payload["options"].update(overrides or {})
                    async with client.stream("POST", "/api/chat", json=payload) as response:
                        if response.status_code >= 400:
                            await response.aread()
                            if send_think and self._think_unsupported(response):
                                continue
                            self._raise_for(response, s.model)
                        async for line in response.aiter_lines():
                            if not line.strip():
                                continue
                            data = json.loads(line)
                            if data.get("error"):
                                raise AIError(str(data["error"]))
                            message = data.get("message", {})
                            # Ollama novo manda o raciocínio separado; o antigo, entre <think>.
                            if message.get("thinking"):
                                yield ("thinking", message["thinking"])
                            was_inside = think_filter.inside
                            piece = think_filter.feed(message.get("content", ""))
                            if think_filter.inside and not was_inside:
                                yield ("thinking", "")
                            if piece:
                                yield ("token", piece)
                            if data.get("done"):
                                self.last_stats = self._stats(data)
                                break
                    break
        except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
            raise _unavailable(s, exc) from exc
        except httpx.TimeoutException as exc:
            raise AIError("O modelo demorou demais para responder.") from exc
        except httpx.HTTPError as exc:
            raise AIError(f"Falha na comunicação com o Ollama: {exc}") from exc
        rest = think_filter.flush()
        if rest:
            yield ("token", rest)
        if self.last_stats is not None:
            yield ("stats", self.last_stats)
