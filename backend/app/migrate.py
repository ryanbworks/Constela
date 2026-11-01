"""Aplica as migrações Alembic programaticamente (na inicialização e após restaurar backups)."""

from __future__ import annotations

from alembic import command
from alembic.config import Config

from app.config import BACKEND_DIR
from app.database import engine


def run_migrations() -> None:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.attributes["configure_logger"] = False
    with engine.begin() as connection:
        cfg.attributes["connection"] = connection
        command.upgrade(cfg, "head")
