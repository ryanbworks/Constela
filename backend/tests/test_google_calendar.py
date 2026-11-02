"""Google Agenda com um Google falso: OAuth, agenda própria, sincronização nos dois sentidos,
compromissos em cache, planejador da semana e desconexão."""

import asyncio
import json
from datetime import date, datetime, time, timedelta, timezone
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import google_calendar as gc
from app.services.growth import week_start
from tests.conftest import PASSWORD
from tests.test_study import shift_running, subject


class FakeGoogle:
    def __init__(self) -> None:
        self.events: dict[str, dict[str, dict]] = {"primary": {}}
        self.calendars_created = 0
        self.refreshes = 0
        self.revoked: list[str] = []
        self.invalid_grant = False
        self.last_auth_form: dict = {}
        self.counter = 0
        gc.transport_override = httpx.MockTransport(self.handler)

    def handler(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.startswith(gc.TOKEN_URL):
            form = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
            if form["grant_type"] == "authorization_code":
                self.last_auth_form = form
                return httpx.Response(200, json={"access_token": "at1", "refresh_token": "rt1", "expires_in": 3600,
                                                 "scope": " ".join(gc.SCOPES)})
            if self.invalid_grant:
                return httpx.Response(400, json={"error": "invalid_grant"})
            self.refreshes += 1
            return httpx.Response(200, json={"access_token": f"at-r{self.refreshes}", "expires_in": 3600})
        if url.startswith(gc.REVOKE_URL):
            self.revoked.append(parse_qs(request.content.decode())["token"][0])
            return httpx.Response(200)
        path = request.url.path.removeprefix("/calendar/v3")
        if request.method == "POST" and path == "/calendars":
            self.calendars_created += 1
            self.events["mental-cal"] = {}
            return httpx.Response(200, json={"id": "mental-cal"})
        parts = path.strip("/").split("/")  # calendars/{cal}/events[/{id}]
        cal = parts[1]
        store = self.events.setdefault(cal, {})
        if request.method == "GET":
            items = [e for e in store.values() if e.get("status") != "cancelled" or request.url.params.get("showDeleted") == "true"]
            return httpx.Response(200, json={"summary": "dono@gmail.com" if cal == "primary" else gc.CALENDAR_NAME, "items": items})
        if request.method == "POST":
            self.counter += 1
            event = {**json.loads(request.content), "id": f"ev{self.counter}", "etag": "v1", "status": "confirmed"}
            store[event["id"]] = event
            return httpx.Response(200, json=event)
        event_id = parts[3]
        if event_id not in store or store[event_id].get("status") == "cancelled":
            return httpx.Response(404, json={"error": {"message": "Not Found"}})
        if request.method == "PATCH":
            event = store[event_id]
            event.update(json.loads(request.content))
            event["etag"] = f"v{int(event['etag'][1:]) + 1}"
            return httpx.Response(200, json=event)
        if request.method == "DELETE":
            store[event_id]["status"] = "cancelled"
            return httpx.Response(204)
        return httpx.Response(405)

    # Ações "feitas pelo usuário no Google".
    def move(self, event_id: str, start: datetime, end: datetime) -> None:
        event = self.events["mental-cal"][event_id]
        event["start"], event["end"] = {"dateTime": start.isoformat()}, {"dateTime": end.isoformat()}
        event["etag"] = f"v{int(event['etag'][1:]) + 1}"

    def add_primary(self, summary: str, start: datetime, end: datetime) -> None:
        self.counter += 1
        self.events["primary"][f"p{self.counter}"] = {"id": f"p{self.counter}", "summary": summary, "status": "confirmed",
                                                      "start": {"dateTime": start.isoformat()}, "end": {"dateTime": end.isoformat()}}


@pytest.fixture
def google():
    fake = FakeGoogle()
    yield fake
    gc.transport_override = None


@pytest.fixture
def loop_client() -> TestClient:
    """Cliente no endereço do próprio PC (o único que o Google aceita no retorno)."""
    client = TestClient(app, base_url="http://127.0.0.1:8000", headers={"X-SC-CSRF": "1"})
    assert client.post("/api/auth/setup", json={"username": "dono", "password": PASSWORD}).status_code == 201
    return client


def connect(client: TestClient, google: FakeGoogle) -> dict:
    client.put("/api/google/credentials", json={"client_id": "123-abc.apps.googleusercontent.com", "client_secret": "segredo-123"})
    url = client.post("/api/google/connect").json()["url"]
    params = parse_qs(urlparse(url).query)
    response = client.get("/api/google/callback", params={"code": "c0de", "state": params["state"][0]}, follow_redirects=False)
    assert response.status_code == 303 and response.headers["location"] == "/configuracoes?google=ok", response.headers["location"]
    return params


def sync() -> dict:
    return asyncio.run(gc.sync())


def at(day: date, hhmm: str) -> datetime:
    h, m = map(int, hhmm.split(":"))
    return datetime.combine(day, time(h, m)).astimezone(timezone.utc)


# --------------------------------------------------------------- conexão
def test_connect_requires_the_pc_address(auth_client, google):
    auth_client.put("/api/google/credentials", json={"client_id": "123-abc.apps.googleusercontent.com", "client_secret": "segredo-123"})
    response = auth_client.post("/api/google/connect")
    assert response.status_code == 409 and "127.0.0.1" in response.json()["detail"]["message"]


def test_oauth_with_pkce_creates_calendar_and_caches_events(loop_client, google):
    tomorrow = date.today() + timedelta(days=1)
    google.add_primary("Dentista", at(tomorrow, "14:00"), at(tomorrow, "15:00"))
    params = connect(loop_client, google)
    assert params["scope"][0].split() == list(gc.SCOPES)
    assert params["code_challenge_method"] == ["S256"] and params["access_type"] == ["offline"]
    assert params["redirect_uri"] == ["http://127.0.0.1:8000/api/google/callback"]
    assert google.last_auth_form["code_verifier"] and google.last_auth_form["redirect_uri"] == params["redirect_uri"][0]

    status = loop_client.get("/api/google/status").json()
    assert status["connected"] and status["calendar_id"] == "mental-cal" and status["account"] == "dono@gmail.com"
    assert status["last_error"] is None and "client_secret" not in status
    events = loop_client.get("/api/google/events").json()["events"]
    assert [e["summary"] for e in events] == ["Dentista"]
    assert google.calendars_created == 1
    export = loop_client.get("/api/export").text
    assert "rt1" not in export and "segredo-123" not in export  # tokens fora da exportação


def test_callback_rejects_wrong_state_and_cancel(loop_client, google):
    loop_client.put("/api/google/credentials", json={"client_id": "123-abc.apps.googleusercontent.com", "client_secret": "segredo-123"})
    loop_client.post("/api/google/connect")
    wrong = loop_client.get("/api/google/callback", params={"code": "x", "state": "outro"}, follow_redirects=False)
    assert "google=erro" in wrong.headers["location"]
    cancelled = loop_client.get("/api/google/callback", params={"error": "access_denied"}, follow_redirects=False)
    assert "cancelou" in cancelled.headers["location"] or "cancelou" in httpx.URL(cancelled.headers["location"]).params.get("mensagem", "")
    assert loop_client.get("/api/google/status").json()["connected"] is False


# ------------------------------------------------------------ sincronização
def test_blocks_go_to_google_and_changes_come_back(loop_client, google):
    connect(loop_client, google)
    english = subject(loop_client, weekly_target_minutes=120)
    day = date.today() + timedelta(days=1)
    created = loop_client.post("/api/study/blocks", json={"blocks": [
        {"subject_id": english["id"], "starts_at": at(day, "19:00").isoformat(), "ends_at": at(day, "19:50").isoformat()},
        {"subject_id": english["id"], "starts_at": at(day, "20:00").isoformat(), "ends_at": at(day, "20:30").isoformat()},
    ]}).json()
    sync()
    mental = google.events["mental-cal"]
    assert sorted(e["summary"] for e in mental.values()) == ["Estudar Inglês", "Estudar Inglês"]
    assert {e["extendedProperties"]["private"]["mental_block_id"] for e in mental.values()} == {b["id"] for b in created}
    blocks = loop_client.get("/api/study/blocks", params={"day": day.isoformat()}).json()
    assert all(b["on_google"] for b in blocks)

    # Movido e apagado no Google: o Constela acompanha.
    first, second = sorted(mental.values(), key=lambda e: e["start"]["dateTime"])
    google.move(first["id"], at(day, "18:00"), at(day, "18:50"))
    mental[second["id"]]["status"] = "cancelled"
    sync()
    blocks = loop_client.get("/api/study/blocks", params={"day": day.isoformat()}).json()
    assert len(blocks) == 1 and datetime.fromisoformat(blocks[0]["starts_at"]) == at(day, "18:00")
    patched_before = mental[first["id"]]["etag"]
    sync()  # nada mudou: não reenvia
    assert mental[first["id"]]["etag"] == patched_before

    # Apagado no Constela: some do Google na próxima sincronização.
    loop_client.delete(f"/api/study/blocks/{blocks[0]['id']}")
    sync()
    assert mental[first["id"]]["status"] == "cancelled"


def test_token_refresh_and_revoked_access(loop_client, google):
    connect(loop_client, google)
    gc.update({"access_expires_at": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()})
    assert sync()["last_error"] is None and google.refreshes == 1
    gc.update({"access_expires_at": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()})
    google.invalid_grant = True
    status = sync()
    assert "Conecte de novo" in status["last_error"]


def test_disconnect_revokes_and_unlinks_blocks(loop_client, google):
    connect(loop_client, google)
    english = subject(loop_client)
    day = date.today() + timedelta(days=1)
    loop_client.post("/api/study/blocks", json={"blocks": [
        {"subject_id": english["id"], "starts_at": at(day, "19:00").isoformat(), "ends_at": at(day, "19:30").isoformat()}]})
    sync()
    assert loop_client.post("/api/google/disconnect").status_code == 200
    assert google.revoked == ["rt1"]
    assert loop_client.get("/api/google/status").json()["connected"] is False
    blocks = loop_client.get("/api/study/blocks", params={"day": day.isoformat()}).json()
    assert len(blocks) == 1 and blocks[0]["on_google"] is False  # o plano continua no Constela


# --------------------------------------------------------------- planejador
def test_planner_respects_windows_busy_time_and_targets(loop_client, google):
    monday = week_start(date.today())
    # Só segunda à noite, para o teste não depender do dia em que roda.
    loop_client.put("/api/study/plan/settings", json={"windows": {str(date.today().weekday()): [["19:00", "22:00"]]}})
    english = subject(loop_client, weekly_target_minutes=60)
    subject(loop_client, "Cálculo", weekly_target_minutes=45)
    subject(loop_client, "Violão")  # sem meta: fica fora
    connect(loop_client, google)
    today = date.today()
    google.add_primary("Jantar", at(today, "19:30"), at(today, "20:30"))
    sync()
    loop_client.post("/api/study/sessions", json={"subject_id": english["id"], "minutes": 10})

    plan = loop_client.post("/api/study/plan/preview").json()
    assert plan["calendar_considered"] is True
    now = datetime.now(timezone.utc)
    for block in plan["blocks"]:
        start, end = datetime.fromisoformat(block["starts_at"]), datetime.fromisoformat(block["ends_at"])
        assert start >= now and start.astimezone().date() == today
        assert not (start < at(today, "20:30") and end > at(today, "19:30"))  # não invade o jantar
        assert at(today, "19:00") <= start and end <= at(today, "22:00")
        assert 15 <= block["minutes"] <= 50
    if now < at(today, "18:50"):
        names = {b["subject"] for b in plan["blocks"]}
        assert names == {"Inglês", "Cálculo"}
        assert sum(b["minutes"] for b in plan["blocks"] if b["subject"] == "Inglês") == 50  # 60 − 10 já estudados
    assert loop_client.get("/api/study/blocks").json() == []  # prévia não salva
    assert monday <= today


def test_timer_inside_block_marks_it_done(auth_client):
    english = subject(auth_client)
    now = datetime.now(timezone.utc)
    block = auth_client.post("/api/study/blocks", json={"blocks": [
        {"subject_id": english["id"], "starts_at": (now - timedelta(minutes=10)).isoformat(), "ends_at": (now + timedelta(minutes=40)).isoformat()}]}).json()[0]
    auth_client.post("/api/study/timer/start", json={"subject_id": english["id"]})
    shift_running(5)
    auth_client.post("/api/study/timer/stop", json={})
    blocks = auth_client.get("/api/study/blocks").json()
    assert blocks[0]["id"] == block["id"] and blocks[0]["status"] == "done"


def test_planner_fills_gaps_with_shorter_blocks_and_variety(auth_client):
    from app.database import SessionLocal
    from app.services.study_plan import plan_week

    today = date.today()
    auth_client.put("/api/study/plan/settings", json={"windows": {str(today.weekday()): [["19:00", "22:00"]]}})
    subject(auth_client, "Inglês", weekly_target_minutes=50)
    subject(auth_client, "Cálculo", weekly_target_minutes=45)
    dinner = (at(today, "19:30"), at(today, "20:30"))
    with SessionLocal() as db:
        blocks = plan_week(db, [dinner], today=today, now=at(today, "08:00"))
    got = [(b.subject, b.starts_at.astimezone().strftime("%H:%M"), b.minutes) for b in blocks]
    # 19:00–19:30 cabe meio bloco de Inglês; depois do jantar, Cálculo (variedade) e o resto de Inglês.
    assert got == [("Inglês", "19:00", 30), ("Cálculo", "20:30", 45), ("Inglês", "21:25", 20)]
