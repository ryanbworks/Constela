"""Google Agenda nos dois sentidos, só com ``httpx``.

- **OAuth** de "app para computador" com PKCE: o retorno vem em
  ``http://127.0.0.1:<porta>/api/google/callback``, então a conexão é feita no navegador do
  PC onde o Constela roda. O refresh token fica em ``app_settings`` (fora da exportação JSON).
- **Permissões mínimas:** ``calendar.app.created`` (o Constela cria e mexe só na própria agenda
  "Constela · Estudos") e ``calendar.events.readonly`` (lê os compromissos para o Painel e para
  não marcar estudo em cima deles). Nenhum outro evento é alterado.
- **Sincronização:** puxa primeiro (eventos do Constela movidos ou apagados no Google voltam para
  os blocos), depois envia os blocos novos ou alterados, depois atualiza o cache de
  compromissos. Nenhuma transação do banco fica aberta durante uma chamada de rede.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlencode

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal, utcnow
from app.models import AppSetting, StudyBlock, Subject

log = logging.getLogger(__name__)

SETTINGS_KEY = "google"
EVENTS_KEY = "google_events"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
API = "https://www.googleapis.com/calendar/v3"
SCOPES = (
    "https://www.googleapis.com/auth/calendar.app.created",
    "https://www.googleapis.com/auth/calendar.events.readonly",
)
CALENDAR_NAME = "Constela · Estudos"
SYNC_SECONDS = 15 * 60
PULL_PAST = timedelta(days=14)
PULL_AHEAD = timedelta(days=60)
EVENTS_AHEAD = timedelta(days=14)

# Transporte HTTP alternativo (nos testes, um Google falso).
transport_override: httpx.AsyncBaseTransport | None = None


class GoogleError(Exception):
    code = "google_error"
    status_code = 502


class GoogleReauth(GoogleError):
    """O acesso expirou ou foi revogado: é preciso conectar de novo."""

    code = "google_reauth"
    status_code = 409


# ------------------------------------------------------------- configuração
def load(db: Session) -> dict:
    row = db.get(AppSetting, SETTINGS_KEY)
    return dict(row.value) if row and isinstance(row.value, dict) else {}


def save(db: Session, changes: dict) -> dict:
    row = db.get(AppSetting, SETTINGS_KEY)
    data = {**(row.value if row and isinstance(row.value, dict) else {}), **changes}
    data = {k: v for k, v in data.items() if v is not None}
    if row:
        row.value = data
    else:
        db.add(AppSetting(key=SETTINGS_KEY, value=data))
    db.flush()
    return data


def update(changes: dict) -> dict:
    """Grava alterações numa sessão própria e curta (usado no meio da sincronização)."""
    with SessionLocal() as db:
        data = save(db, changes)
        db.commit()
        return data


def is_connected(data: dict) -> bool:
    return bool(data.get("refresh_token") and data.get("client_id") and data.get("client_secret"))


def public_status(data: dict) -> dict:
    return {
        "configured": bool(data.get("client_id") and data.get("client_secret")),
        "connected": is_connected(data),
        "account": data.get("account"),
        "calendar_id": data.get("calendar_id"),
        "last_sync_at": data.get("last_sync_at"),
        "last_error": data.get("last_error"),
        "client_id": data.get("client_id"),
    }


def cached_events(db: Session) -> dict:
    row = db.get(AppSetting, EVENTS_KEY)
    return dict(row.value) if row and isinstance(row.value, dict) else {"fetched_at": None, "events": []}


def _save_events(payload: dict) -> None:
    with SessionLocal() as db:
        row = db.get(AppSetting, EVENTS_KEY)
        if row:
            row.value = payload
        else:
            db.add(AppSetting(key=EVENTS_KEY, value=payload))
        db.commit()


# ----------------------------------------------------------------- OAuth
def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def begin_auth(db: Session, redirect_uri: str) -> str:
    """URL de autorização. Guarda o ``state`` e o verificador PKCE para o retorno."""
    data = load(db)
    if not (data.get("client_id") and data.get("client_secret")):
        raise GoogleError("Informe o client ID e o client secret antes de conectar.")
    verifier = secrets.token_urlsafe(64)
    state = secrets.token_urlsafe(24)
    save(db, {"pending": {"state": state, "verifier": verifier, "redirect_uri": redirect_uri, "at": utcnow().isoformat()}})
    params = {
        "client_id": data["client_id"],
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": " ".join(SCOPES),
        "access_type": "offline",
        "prompt": "consent",  # garante o refresh token mesmo em reconexões
        "include_granted_scopes": "true",
        "code_challenge": _b64(hashlib.sha256(verifier.encode()).digest()),
        "code_challenge_method": "S256",
        "state": state,
    }
    return f"{AUTH_URL}?{urlencode(params)}"


def _client(timeout: float = 20.0) -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=8.0), transport=transport_override)


async def _post_form(url: str, form: dict) -> httpx.Response:
    try:
        async with _client() as client:
            return await client.post(url, data=form)
    except httpx.HTTPError as exc:
        raise GoogleError(f"Não consegui falar com o Google ({type(exc).__name__}). Confira a internet do PC.") from exc


async def finish_auth(data: dict, code: str, state: str) -> dict:
    """Troca o código pelo token. Devolve as alterações a gravar."""
    pending = data.get("pending") or {}
    if not pending or not secrets.compare_digest(str(pending.get("state", "")), state or ""):
        raise GoogleError("O retorno do Google não corresponde a este pedido. Tente conectar de novo.")
    response = await _post_form(TOKEN_URL, {
        "client_id": data["client_id"], "client_secret": data["client_secret"], "code": code,
        "code_verifier": pending["verifier"], "grant_type": "authorization_code", "redirect_uri": pending["redirect_uri"],
    })
    if response.status_code >= 400:
        raise GoogleError(f"O Google recusou a conexão: {_error_text(response)}")
    tokens = response.json()
    if not tokens.get("refresh_token"):
        raise GoogleError("O Google não enviou o token de atualização. Remova o acesso do app em "
                          "myaccount.google.com/permissions e conecte de novo.")
    granted = set((tokens.get("scope") or "").split())
    missing = [s for s in SCOPES if s not in granted] if granted else []
    if missing:
        raise GoogleError("A permissão não foi concedida por completo. Marque as duas caixas na tela do Google.")
    return {
        "refresh_token": tokens["refresh_token"],
        "access_token": tokens.get("access_token"),
        "access_expires_at": (utcnow() + timedelta(seconds=int(tokens.get("expires_in", 3600)))).isoformat(),
        "connected_at": utcnow().isoformat(),
        "pending": None,
        "last_error": None,
    }


def _error_text(response: httpx.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        return f"erro {response.status_code}"
    err = body.get("error")
    if isinstance(err, dict):
        return err.get("message") or f"erro {response.status_code}"
    return body.get("error_description") or str(err or response.status_code)


async def access_token(data: dict) -> tuple[str, dict]:
    """Token de acesso válido (renova se faltar menos de 1 minuto). Devolve o token e as alterações."""
    expires = data.get("access_expires_at")
    if data.get("access_token") and expires and datetime.fromisoformat(expires) - timedelta(seconds=60) > utcnow():
        return data["access_token"], {}
    response = await _post_form(TOKEN_URL, {
        "client_id": data["client_id"], "client_secret": data["client_secret"],
        "refresh_token": data["refresh_token"], "grant_type": "refresh_token",
    })
    if response.status_code == 400 and "invalid_grant" in response.text:
        raise GoogleReauth("O acesso ao Google expirou ou foi revogado. Conecte de novo em Configurações.")
    if response.status_code >= 400:
        raise GoogleError(f"Não consegui renovar o acesso ao Google: {_error_text(response)}")
    tokens = response.json()
    changes = {
        "access_token": tokens["access_token"],
        "access_expires_at": (utcnow() + timedelta(seconds=int(tokens.get("expires_in", 3600)))).isoformat(),
    }
    return tokens["access_token"], changes


async def revoke(data: dict) -> None:
    token = data.get("refresh_token") or data.get("access_token")
    if token:
        try:
            await _post_form(REVOKE_URL, {"token": token})
        except GoogleError:
            pass  # desconectar localmente vale mesmo sem internet


# ------------------------------------------------------------------- API
class Calendar:
    def __init__(self, token: str):
        self.token = token

    async def _call(self, method: str, path: str, *, params: dict | None = None, json: dict | None = None) -> httpx.Response:
        try:
            async with _client() as client:
                response = await client.request(method, f"{API}{path}", params=params, json=json,
                                                headers={"Authorization": f"Bearer {self.token}"})
        except httpx.HTTPError as exc:
            raise GoogleError(f"Não consegui falar com o Google ({type(exc).__name__}).") from exc
        if response.status_code == 401:
            raise GoogleReauth("O Google recusou o acesso. Conecte de novo em Configurações.")
        return response

    async def create_calendar(self) -> str:
        response = await self._call("POST", "/calendars", json={"summary": CALENDAR_NAME, "description": "Blocos de estudo planejados no Constela."})
        if response.status_code >= 400:
            raise GoogleError(f"Não consegui criar a agenda {CALENDAR_NAME}: {_error_text(response)}")
        return response.json()["id"]

    async def list_events(self, calendar_id: str, time_min: datetime, time_max: datetime, *, show_deleted: bool = False) -> tuple[list[dict], str | None]:
        """Eventos (com repetição expandida) e o nome da agenda."""
        items, page, summary = [], None, None
        while True:
            params = {
                "timeMin": time_min.isoformat(), "timeMax": time_max.isoformat(), "singleEvents": "true",
                "orderBy": "startTime", "maxResults": "250", "showDeleted": "true" if show_deleted else "false",
            }
            if page:
                params["pageToken"] = page
            response = await self._call("GET", f"/calendars/{calendar_id}/events", params=params)
            if response.status_code == 404:
                raise GoogleError("A agenda não foi encontrada no Google.")
            if response.status_code >= 400:
                raise GoogleError(f"Não consegui ler a agenda: {_error_text(response)}")
            body = response.json()
            summary = summary or body.get("summary")
            items.extend(body.get("items", []))
            page = body.get("nextPageToken")
            if not page:
                return items, summary

    async def insert(self, calendar_id: str, event: dict) -> dict:
        response = await self._call("POST", f"/calendars/{calendar_id}/events", json=event)
        if response.status_code >= 400:
            raise GoogleError(f"Não consegui criar o evento: {_error_text(response)}")
        return response.json()

    async def patch(self, calendar_id: str, event_id: str, event: dict) -> dict | None:
        """Atualiza o evento. ``None`` se ele não existe mais no Google."""
        response = await self._call("PATCH", f"/calendars/{calendar_id}/events/{event_id}", json=event)
        if response.status_code in (404, 410):
            return None
        if response.status_code >= 400:
            raise GoogleError(f"Não consegui atualizar o evento: {_error_text(response)}")
        return response.json()

    async def delete(self, calendar_id: str, event_id: str) -> None:
        response = await self._call("DELETE", f"/calendars/{calendar_id}/events/{event_id}")
        if response.status_code >= 400 and response.status_code not in (404, 410):
            raise GoogleError(f"Não consegui apagar o evento: {_error_text(response)}")


def _when(value: dict | None) -> tuple[datetime | None, bool]:
    """Início/fim de um evento do Google: (momento em UTC, dia inteiro?)."""
    if not value:
        return None, False
    if value.get("dateTime"):
        return datetime.fromisoformat(value["dateTime"].replace("Z", "+00:00")).astimezone(timezone.utc), False
    if value.get("date"):
        day = datetime.fromisoformat(value["date"])
        return day.astimezone().astimezone(timezone.utc), True
    return None, False


def event_body(block: dict) -> dict:
    done = block["status"] == "done"
    return {
        "summary": f"{'Estudou' if done else 'Estudar'} {block['subject']}",
        "description": "Bloco de estudo planejado no Constela. Mover ou apagar aqui também muda no Constela.",
        "start": {"dateTime": block["starts_at"].astimezone().isoformat()},
        "end": {"dateTime": block["ends_at"].astimezone().isoformat()},
        "extendedProperties": {"private": {"mental_block_id": block["id"]}},
    }


# ---------------------------------------------------------------- sincronização
_lock: asyncio.Lock | None = None
_wake: asyncio.Event | None = None


def _get_lock() -> asyncio.Lock:
    global _lock
    if _lock is None:
        _lock = asyncio.Lock()
    return _lock


def request_sync() -> None:
    """Pede uma sincronização logo (o laço de fundo acorda)."""
    if _wake is not None:
        _wake.set()


def queue_delete(db: Session, event_id: str) -> None:
    """Evento a apagar no Google na próxima sincronização (o bloco já sumiu daqui)."""
    data = load(db)
    pending = list(data.get("pending_deletes") or [])
    if event_id not in pending:
        pending.append(event_id)
    save(db, {"pending_deletes": pending})


async def sync() -> dict:
    """Uma rodada completa. Devolve o estado público (com ``last_error`` se algo falhou)."""
    async with _get_lock():
        with SessionLocal() as db:
            data = load(db)
        if not is_connected(data):
            return public_status(data)
        try:
            token, changes = await access_token(data)
            if changes:
                data = update(changes)
            api = Calendar(token)
            calendar_id = data.get("calendar_id")
            if not calendar_id:
                calendar_id = await api.create_calendar()
                data = update({"calendar_id": calendar_id})
            await _pull(api, calendar_id)
            data = await _deletes(api, calendar_id, data)
            await _push(api, calendar_id)
            await _refresh_events(api, data)
            data = update({"last_sync_at": utcnow().isoformat(), "last_error": None})
        except GoogleReauth as exc:
            data = update({"last_error": str(exc), "access_token": None, "access_expires_at": None})
        except GoogleError as exc:
            log.warning("Sincronização com o Google falhou: %s", exc)
            data = update({"last_error": str(exc)})
        return public_status(data)


async def _pull(api: Calendar, calendar_id: str) -> None:
    """Eventos do Constela movidos ou apagados no Google voltam para os blocos."""
    now = utcnow()
    events, _ = await api.list_events(calendar_id, now - PULL_PAST, now + PULL_AHEAD, show_deleted=True)
    with SessionLocal() as db:
        for event in events:
            block_id = ((event.get("extendedProperties") or {}).get("private") or {}).get("mental_block_id")
            block = db.get(StudyBlock, block_id) if block_id else None
            if block is None or block.google_event_id != event.get("id"):
                continue
            if event.get("status") == "cancelled":
                if block.status == "planned":
                    db.delete(block)  # apagado no Google: some daqui também
                continue
            if event.get("etag") == block.google_etag:
                continue
            start, _ = _when(event.get("start"))
            end, _ = _when(event.get("end"))
            if start and end and end > start:
                block.starts_at, block.ends_at = start, end
            block.google_etag = event.get("etag")
            block.synced_at = utcnow()
            block.updated_at = block.synced_at  # já está igual ao Google: não reenviar
        db.commit()


async def _deletes(api: Calendar, calendar_id: str, data: dict) -> dict:
    pending = list(data.get("pending_deletes") or [])
    for event_id in list(pending):
        await api.delete(calendar_id, event_id)
        pending.remove(event_id)
        data = update({"pending_deletes": pending})
    return data


async def _push(api: Calendar, calendar_id: str) -> None:
    """Envia blocos novos ou alterados (um por vez, gravando o resultado logo em seguida)."""
    with SessionLocal() as db:
        rows = db.execute(
            select(StudyBlock, Subject.name).join(Subject, Subject.id == StudyBlock.subject_id)
            .where(StudyBlock.status != "skipped")
        ).all()
        todo = [
            {"id": b.id, "subject": name, "starts_at": b.starts_at, "ends_at": b.ends_at, "status": b.status,
             "google_event_id": b.google_event_id}
            for b, name in rows
            if b.google_event_id is None or b.synced_at is None or b.updated_at > b.synced_at
        ]
    for block in todo:
        body = event_body(block)
        saved = await api.patch(calendar_id, block["google_event_id"], body) if block["google_event_id"] else None
        if saved is None:
            saved = await api.insert(calendar_id, body)
        with SessionLocal() as db:
            row = db.get(StudyBlock, block["id"])
            if row is None:  # apagado aqui enquanto enviava
                queue_delete(db, saved["id"])
            else:
                row.google_event_id, row.google_etag = saved["id"], saved.get("etag")
                row.synced_at = utcnow()
                row.updated_at = row.synced_at
            db.commit()


async def _refresh_events(api: Calendar, data: dict) -> None:
    """Cache dos próximos compromissos da agenda principal (para o Painel e o planejador)."""
    now = utcnow()
    start = now.astimezone().replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
    items, summary = await api.list_events("primary", start, now + EVENTS_AHEAD)
    events = []
    for event in items:
        if event.get("status") == "cancelled" or event.get("transparency") == "transparent":
            continue
        begin, all_day = _when(event.get("start"))
        end, _ = _when(event.get("end"))
        if begin and end:
            events.append({"id": event.get("id"), "summary": (event.get("summary") or "(sem título)")[:200],
                           "start": begin.isoformat(), "end": end.isoformat(), "all_day": all_day})
    _save_events({"fetched_at": now.isoformat(), "events": events})
    if summary and not data.get("account"):
        update({"account": summary})


def busy_intervals(db: Session) -> list[tuple[datetime, datetime]]:
    """Horários ocupados pelos compromissos em cache (eventos de dia inteiro não bloqueiam)."""
    out = []
    for event in cached_events(db).get("events", []):
        if event.get("all_day"):
            continue
        out.append((datetime.fromisoformat(event["start"]), datetime.fromisoformat(event["end"])))
    return out


async def background_loop(interval_seconds: int = SYNC_SECONDS) -> None:
    global _wake
    _wake = asyncio.Event()
    while True:
        try:
            await asyncio.wait_for(_wake.wait(), timeout=interval_seconds)
        except asyncio.TimeoutError:
            pass
        _wake.clear()
        try:
            with SessionLocal() as db:
                connected = is_connected(load(db))
            if connected:
                await sync()
        except Exception:  # pragma: no cover - nunca derrubar o servidor por causa da agenda
            log.exception("Falha na sincronização com o Google")


def describe(data: dict) -> dict[str, Any]:
    return public_status(data)
