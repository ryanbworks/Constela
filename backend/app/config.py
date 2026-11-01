"""Configuração da aplicação, lida de variáveis de ambiente (ou de ``backend/.env``).

Variáveis suportadas (todas opcionais — veja ``.env.example``):

- ``SC_DATA_DIR``: pasta do banco, fotos e backups (padrão: ``backend/data``).
- ``SC_DATABASE_URL``: URL SQLAlchemy alternativa (ex.: PostgreSQL no futuro).
- ``SC_ALLOWED_HOSTS``: valores aceitos no cabeçalho Host. ``auto`` (padrão) aceita
  localhost, o nome do computador e os IPs locais; ``*`` aceita qualquer host.
- ``SC_ALLOWED_ORIGINS``: origens extras liberadas no CORS (padrão: nenhuma — o
  frontend é servido pela mesma origem da API).
- ``SC_COOKIE_SECURE``: ``auto`` (padrão: Secure quando a requisição chega por HTTPS),
  ``true`` ou ``false``.
- ``SC_SESSION_DAYS``: validade das sessões em dias (padrão: 30).
- ``SC_OLLAMA_URL`` / ``SC_OLLAMA_MODEL``: valores padrão da IA (editáveis na tela de configurações).
- ``SC_AUTO_BACKUP_HOURS``: intervalo do backup automático (0 desativa).
- ``SC_FRONTEND_DIST``: pasta com o build do frontend, servido em ``/`` se existir.
- ``SC_SEMANTIC_INDEX_SECONDS``: intervalo máximo entre rodadas do indexador semântico
  (padrão: 300; ele também roda alguns segundos após cada gravação). ``0`` desativa.
- ``SC_REVIEW_CHECK_SECONDS``: de quanto em quanto tempo verificar se há revisão semanal/mensal
  a criar e reflexões pendentes a gerar (padrão: 1800). ``0`` desativa.
"""

from __future__ import annotations

import os
import socket
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent

load_dotenv(BACKEND_DIR / ".env")


def _split(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def _local_hosts() -> list[str]:
    """Nomes e IPs pelos quais esta máquina pode ser acessada na rede local."""
    hosts = {"localhost", "127.0.0.1", "::1", "testserver"}
    try:
        hostname = socket.gethostname()
        hosts.update({hostname, hostname.lower(), f"{hostname.lower()}.local"})
        for info in socket.getaddrinfo(hostname, None):
            hosts.add(str(info[4][0]).split("%")[0])
    except OSError:
        pass
    # Descobre o IP da interface de saída padrão (não envia nenhum pacote).
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("10.255.255.255", 1))
            hosts.add(probe.getsockname()[0])
    except OSError:
        pass
    return sorted(hosts)


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    database_url_override: str | None = None
    allowed_hosts: list[str] = field(default_factory=list)
    allowed_origins: list[str] = field(default_factory=list)
    cookie_secure: str = "auto"
    session_days: int = 30
    ollama_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen3:4b"
    auto_backup_hours: int = 24
    auto_backup_keep: int = 10
    semantic_index_seconds: int = 300
    review_check_seconds: int = 1800
    frontend_dist: Path | None = None
    max_photo_bytes: int = 5 * 1024 * 1024
    max_backup_bytes: int = 500 * 1024 * 1024

    @property
    def db_path(self) -> Path:
        return self.data_dir / "brain.db"

    @property
    def database_url(self) -> str:
        return self.database_url_override or f"sqlite:///{self.db_path.as_posix()}"

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def photos_dir(self) -> Path:
        return self.data_dir / "photos"

    @property
    def backups_dir(self) -> Path:
        return self.data_dir / "backups"

    @property
    def setup_code_file(self) -> Path:
        return self.data_dir / "setup_code.txt"

    def ensure_dirs(self) -> None:
        for path in (self.data_dir, self.photos_dir, self.backups_dir):
            path.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    data_dir = Path(os.environ.get("SC_DATA_DIR", BACKEND_DIR / "data")).resolve()
    dist = Path(os.environ.get("SC_FRONTEND_DIST", PROJECT_DIR / "frontend" / "dist"))
    hosts_env = os.environ.get("SC_ALLOWED_HOSTS", "auto").strip()
    if hosts_env == "*":
        allowed_hosts = ["*"]
    else:
        extra = [h for h in _split(hosts_env) if h != "auto"]
        allowed_hosts = sorted(set(_local_hosts()) | set(extra)) if "auto" in hosts_env or not extra else extra
    settings = Settings(
        data_dir=data_dir,
        database_url_override=os.environ.get("SC_DATABASE_URL") or None,
        allowed_hosts=allowed_hosts,
        allowed_origins=_split(os.environ.get("SC_ALLOWED_ORIGINS", "")),
        cookie_secure=os.environ.get("SC_COOKIE_SECURE", "auto").strip().lower(),
        session_days=int(os.environ.get("SC_SESSION_DAYS", "30")),
        ollama_url=os.environ.get("SC_OLLAMA_URL", "http://127.0.0.1:11434"),
        ollama_model=os.environ.get("SC_OLLAMA_MODEL", "qwen3:4b"),
        auto_backup_hours=int(os.environ.get("SC_AUTO_BACKUP_HOURS", "24")),
        auto_backup_keep=int(os.environ.get("SC_AUTO_BACKUP_KEEP", "10")),
        semantic_index_seconds=int(os.environ.get("SC_SEMANTIC_INDEX_SECONDS", "300")),
        review_check_seconds=int(os.environ.get("SC_REVIEW_CHECK_SECONDS", "1800")),
        frontend_dist=dist if (dist / "index.html").exists() else None,
    )
    settings.ensure_dirs()
    return settings
