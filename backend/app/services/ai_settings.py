"""Configurações da IA (Ollama), persistidas na tabela ``app_settings``."""

from __future__ import annotations

from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AppSetting

SETTINGS_KEY = "ai"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "[::1]"}


class AISettings(BaseModel):
    ollama_url: str = "http://127.0.0.1:11434"
    model: str = Field("qwen3:4b", min_length=1, max_length=200)
    temperature: float = Field(0.3, ge=0, le=2)
    top_p: float = Field(0.9, gt=0, le=1)
    num_ctx: int = Field(4096, ge=512, le=32768)
    num_predict: int = Field(768, ge=32, le=8192)
    # None = Ollama decide. Em um Xeon de 18 núcleos, 16–18 costuma ser um bom valor.
    num_thread: int | None = Field(None, ge=1, le=128)
    keep_alive: str = Field("15m", max_length=20)
    # Modo "pensamento" do Qwen3: mais lento na CPU; desligado por padrão.
    think: bool = False
    request_timeout: int = Field(300, ge=10, le=3600)
    # Autorização explícita para enviar dados a um Ollama fora desta máquina.
    allow_remote: bool = False
    # Busca por significado: modelo de embeddings do Ollama (ex.: nomic-embed-text, bge-m3).
    semantic_enabled: bool = True
    embed_model: str = Field("nomic-embed-text", min_length=1, max_length=200)
    # Boost: um Ollama mais rápido (ex.: a GPU de um PC). Quando ligado e respondendo, atende
    # no lugar da IA normal (ollama_url/model); se não responder, a normal assume sozinha.
    boost_url: str | None = Field(None, max_length=300)
    boost_model: str | None = Field(None, max_length=200)
    boost_enabled: bool = True

    @field_validator("ollama_url")
    @classmethod
    def _valid_url(cls, value: str) -> str:
        value = value.strip().rstrip("/")
        parsed = urlparse(value)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise ValueError("Informe uma URL http(s) válida, ex.: http://127.0.0.1:11434")
        return value

    @field_validator("boost_url")
    @classmethod
    def _valid_boost(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return cls._valid_url(value)

    @field_validator("boost_model")
    @classmethod
    def _clean_boost_model(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @model_validator(mode="after")
    def _local_unless_allowed(self) -> "AISettings":
        boost_host = urlparse(self.boost_url).hostname if self.boost_url else None
        if not self.allow_remote and boost_host and boost_host not in LOCAL_HOSTS:
            raise ValueError(
                "O endereço do Boost não é local. Marque 'permitir servidor remoto' para "
                "autorizar explicitamente o envio de dados para outra máquina."
            )
        if not self.allow_remote and not self.is_local:
            raise ValueError(
                "O endereço do Ollama não é local. Marque 'permitir servidor remoto' para "
                "autorizar explicitamente o envio de dados para outra máquina."
            )
        return self

    @property
    def is_local(self) -> bool:
        return (urlparse(self.ollama_url).hostname or "") in LOCAL_HOSTS


def default_ai_settings() -> AISettings:
    """Padrões vindos do ambiente (SC_OLLAMA_URL / SC_OLLAMA_MODEL).

    Um endereço remoto definido pelo administrador no ``.env`` conta como autorização explícita.
    """
    env = get_settings()
    host = urlparse(env.ollama_url).hostname or ""
    return AISettings(ollama_url=env.ollama_url, model=env.ollama_model, allow_remote=host not in LOCAL_HOSTS)


def get_ai_settings(db: Session) -> AISettings:
    row = db.get(AppSetting, SETTINGS_KEY)
    if row and isinstance(row.value, dict):
        try:
            return AISettings(**row.value)
        except ValueError:
            pass  # configuração corrompida: volta ao padrão
    return default_ai_settings()


def save_ai_settings(db: Session, settings: AISettings) -> AISettings:
    row = db.get(AppSetting, SETTINGS_KEY)
    data = settings.model_dump()
    if row:
        row.value = data
    else:
        db.add(AppSetting(key=SETTINGS_KEY, value=data))
    db.commit()
    return settings
