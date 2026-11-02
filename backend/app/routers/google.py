"""Google Agenda: credenciais, conexão (OAuth), sincronização e compromissos em cache."""

from __future__ import annotations

from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_auth
from app.schemas.common import OkResponse
from app.schemas.study import CalendarEvents, GoogleCredentials, GoogleStatus
from app.services import google_calendar as gc

router = APIRouter(prefix="/api/google", tags=["google agenda"], dependencies=[Depends(require_auth)])

LOOPBACK = {"127.0.0.1", "localhost"}


def _redirect_uri(request: Request) -> str:
    host = request.url.hostname if request.url.hostname in LOOPBACK else "127.0.0.1"
    port = request.url.port or (443 if request.url.scheme == "https" else 80)
    return f"http://{host}:{port}/api/google/callback"


def _status(request: Request, data: dict) -> GoogleStatus:
    return GoogleStatus(**gc.public_status(data), redirect_uri=_redirect_uri(request))


def _error(exc: gc.GoogleError) -> HTTPException:
    return HTTPException(exc.status_code, {"code": exc.code, "message": str(exc)})


@router.get("/status", response_model=GoogleStatus)
def read_status(request: Request, db: Session = Depends(get_db)) -> GoogleStatus:
    return _status(request, gc.load(db))


@router.put("/credentials", response_model=GoogleStatus)
def save_credentials(body: GoogleCredentials, request: Request, db: Session = Depends(get_db)) -> GoogleStatus:
    """Client ID e secret do projeto do Google Cloud. Trocar o cliente exige conectar de novo."""
    data = gc.load(db)
    changes = {"client_id": body.client_id.strip(), "client_secret": body.client_secret.strip()}
    if data.get("client_id") and data["client_id"] != changes["client_id"]:
        changes.update(refresh_token=None, access_token=None, access_expires_at=None, calendar_id=None, account=None)
    data = gc.save(db, changes)
    db.commit()
    return _status(request, data)


@router.post("/connect")
def connect(request: Request, db: Session = Depends(get_db)) -> dict:
    """URL para autorizar no Google. Precisa ser aberta no PC onde o Constela roda."""
    if request.url.hostname not in LOOPBACK:
        port = request.url.port or 80
        raise HTTPException(status.HTTP_409_CONFLICT, {
            "code": "google_needs_loopback",
            "message": f"Para conectar, abra o Constela no próprio PC em http://127.0.0.1:{port}/configuracoes. "
                       "O Google só devolve a autorização para este endereço.",
        })
    try:
        url = gc.begin_auth(db, _redirect_uri(request))
    except gc.GoogleError as exc:
        raise _error(exc) from exc
    db.commit()
    return {"url": url}


@router.get("/callback", include_in_schema=False)
async def callback(request: Request, code: str | None = None, state: str | None = None, error: str | None = None,
                   db: Session = Depends(get_db)) -> RedirectResponse:
    """Retorno do Google: troca o código pelo token, cria a agenda e sincroniza."""
    if error or not code:
        message = "Você cancelou a autorização." if error == "access_denied" else "O Google não autorizou a conexão."
        return RedirectResponse(f"/configuracoes?google=erro&mensagem={quote(message)}", status_code=303)
    data = gc.load(db)
    db.rollback()  # nada aberto durante a chamada ao Google
    try:
        changes = await gc.finish_auth(data, code, state or "")
    except gc.GoogleError as exc:
        gc.update({"pending": None})
        return RedirectResponse(f"/configuracoes?google=erro&mensagem={quote(str(exc))}", status_code=303)
    gc.update(changes)
    result = await gc.sync()
    if result.get("last_error"):
        return RedirectResponse(f"/configuracoes?google=erro&mensagem={quote(result['last_error'])}", status_code=303)
    return RedirectResponse("/configuracoes?google=ok", status_code=303)


@router.post("/disconnect", response_model=OkResponse)
async def disconnect(db: Session = Depends(get_db)) -> OkResponse:
    """Revoga o acesso no Google e apaga os tokens. Os blocos continuam no Constela."""
    data = gc.load(db)
    db.rollback()
    await gc.revoke(data)
    gc.update({"refresh_token": None, "access_token": None, "access_expires_at": None, "calendar_id": None,
               "account": None, "last_sync_at": None, "last_error": None, "pending_deletes": None})
    from app.database import SessionLocal
    from app.models import StudyBlock
    from sqlalchemy import update

    with SessionLocal() as session:
        session.execute(update(StudyBlock).values(google_event_id=None, google_etag=None, synced_at=None))
        session.commit()
    gc._save_events({"fetched_at": None, "events": []})
    return OkResponse()


@router.post("/sync", response_model=GoogleStatus)
async def sync_now(request: Request, db: Session = Depends(get_db)) -> GoogleStatus:
    db.rollback()
    data = await gc.sync()
    with_uri = {**data, "redirect_uri": _redirect_uri(request)}
    return GoogleStatus(**with_uri)


@router.get("/events", response_model=CalendarEvents)
def events(db: Session = Depends(get_db)) -> CalendarEvents:
    """Próximos compromissos (cache da última sincronização)."""
    return CalendarEvents(**gc.cached_events(db))
