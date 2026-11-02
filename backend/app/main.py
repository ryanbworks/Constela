"""Aplicação FastAPI do Segundo Cérebro.

Execute com:  uvicorn app.main:app --host 0.0.0.0 --port 8000
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import func, select
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app import __version__
from app.config import get_settings
from app.database import SessionLocal
from app.migrate import run_migrations
from app.models import User
from app.routers import ai, auth, google, growth, inbox, journal, memories, notes, overview, people, reflection, relationships, semantic, study, system
from app.security import CSRF_HEADER, get_setup_code
from app.services import brain_registry, growth_registry, reflection_registry, semantic_sources, study_registry  # noqa: F401  (registram fontes, backlinks e contexto)
from app.services.backup import maybe_auto_backup
from app.services.reflection import background_loop as reviews_loop
from app.services.semantic import background_loop as semantic_loop
from app.services.google_calendar import background_loop as google_loop

log = logging.getLogger("segundo_cerebro")

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

CSP = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self'",
        # React Flow e animações usam atributos style inline.
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "manifest-src 'self'",
        "worker-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
    ]
)


class SecurityMiddleware:
    """Cabeçalhos de segurança + proteção CSRF para a API.

    Requisições que alteram dados precisam do cabeçalho ``X-SC-CSRF``. Navegadores
    não permitem que outro site envie cabeçalhos personalizados sem passar pelo CORS,
    que está fechado por padrão — então um site malicioso não consegue agir em nome
    do usuário logado. Se o cabeçalho ``Origin`` vier, ele também precisa bater.
    """

    def __init__(self, app: ASGIApp, allowed_origins: list[str]):
        self.app = app
        self.allowed_origins = set(allowed_origins)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path: str = scope["path"]
        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope["headers"]}

        if path.startswith("/api/") and scope["method"] not in SAFE_METHODS:
            origin = headers.get("origin")
            host = headers.get("host", "")
            if headers.get(CSRF_HEADER) != "1" or (
                origin and urlparse(origin).netloc != host and origin not in self.allowed_origins
            ):
                response = JSONResponse({"detail": "Requisição bloqueada (proteção CSRF)."}, status_code=403)
                await response(scope, receive, send)
                return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                extra = [
                    (b"x-content-type-options", b"nosniff"),
                    (b"x-frame-options", b"DENY"),
                    (b"referrer-policy", b"no-referrer"),
                    (b"permissions-policy", b"camera=(), microphone=(), geolocation=(), interest-cohort=()"),
                    (b"content-security-policy", CSP.encode()),
                    (b"cross-origin-opener-policy", b"same-origin"),
                ]
                if path.startswith("/api/"):
                    existing = {k.lower() for k, _ in message.get("headers", [])}
                    if b"cache-control" not in existing:
                        extra.append((b"cache-control", b"no-store"))
                message["headers"] = list(message.get("headers", [])) + extra
            await send(message)

        await self.app(scope, receive, send_with_headers)


async def _periodic_backups() -> None:
    while True:
        await asyncio.sleep(3600)
        try:
            await asyncio.to_thread(maybe_auto_backup)
        except Exception:  # pragma: no cover - nunca derrubar o servidor por causa do backup
            log.exception("Falha no backup automático")


@contextlib.asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    run_migrations()
    try:
        maybe_auto_backup()
    except Exception:  # pragma: no cover
        log.exception("Falha no backup automático")
    with SessionLocal() as db:
        if not db.scalar(select(func.count()).select_from(User)):
            code = get_setup_code()
            message = (
                "\n" + "=" * 64 + "\n"
                "  Segundo Cérebro: nenhuma conta criada ainda.\n"
                "  Abra o site e crie sua conta. Se estiver em outro dispositivo,\n"
                f"  informe o código de configuração: {code}\n" + "=" * 64
            )
            print(message, flush=True)
    settings = get_settings()
    tasks = []
    if settings.auto_backup_hours > 0:
        tasks.append(asyncio.create_task(_periodic_backups()))
    if settings.semantic_index_seconds > 0:
        tasks.append(asyncio.create_task(semantic_loop(settings.semantic_index_seconds)))
    if settings.review_check_seconds > 0:
        tasks.append(asyncio.create_task(reviews_loop(settings.review_check_seconds)))
    # Google Agenda: só trabalha quando conectado; acorda a cada 15 min ou quando um bloco muda.
    tasks.append(asyncio.create_task(google_loop()))
    yield
    for task in tasks:
        task.cancel()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Segundo Cérebro",
        version=__version__,
        lifespan=lifespan,
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )

    for module in (auth, people, relationships, memories, notes, journal, inbox, growth, study, google, reflection, overview, ai, semantic, system):
        app.include_router(module.router)

    @app.get("/api/health", tags=["sistema"])
    def health() -> dict:
        return {"status": "ok", "version": __version__}

    @app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
    def api_not_found(path: str) -> None:
        raise HTTPException(404, "Rota da API não encontrada.")

    if settings.frontend_dist:
        _mount_frontend(app, settings.frontend_dist)

    # Ordem: o último adicionado executa primeiro.
    app.add_middleware(SecurityMiddleware, allowed_origins=settings.allowed_origins)
    if settings.allowed_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.allowed_origins,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
            allow_headers=["Content-Type", "X-SC-CSRF"],
        )
    if "*" not in settings.allowed_hosts:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts)
    return app


def _mount_frontend(app: FastAPI, dist: Path) -> None:
    dist = dist.resolve()
    index = dist / "index.html"

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str) -> FileResponse:
        candidate = (dist / path).resolve()
        if path and candidate.is_file() and dist in candidate.parents:
            headers = {}
            if path.startswith("assets/"):
                headers["Cache-Control"] = "public, max-age=31536000, immutable"
            elif path in ("sw.js", "registerSW.js", "manifest.webmanifest") or path.startswith("workbox-"):
                headers["Cache-Control"] = "no-cache"
            return FileResponse(candidate, headers=headers)
        # Rotas do React Router: sempre devolvem o index.html.
        return FileResponse(index, headers={"Cache-Control": "no-cache"})


app = create_app()
