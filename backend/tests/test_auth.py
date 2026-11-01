from fastapi.testclient import TestClient

from app.main import app
from app.security import hash_password, verify_password
from tests.conftest import PASSWORD


def test_password_hash_roundtrip():
    stored = hash_password("minha senha")
    assert stored.startswith("scrypt$")
    assert verify_password("minha senha", stored)
    assert not verify_password("outra senha", stored)
    assert not verify_password("minha senha", "lixo")


def test_setup_then_status(client):
    status = client.get("/api/auth/status").json()
    assert status["setup_required"] is True
    assert status["authenticated"] is False

    response = client.post("/api/auth/setup", json={"username": "dono", "password": PASSWORD})
    assert response.status_code == 201
    status = client.get("/api/auth/status").json()
    assert status == {**status, "setup_required": False, "authenticated": True}
    assert status["user"]["username"] == "dono"

    # Só uma conta pode ser criada.
    again = client.post("/api/auth/setup", json={"username": "outro", "password": PASSWORD})
    assert again.status_code == 409


def test_setup_from_network_requires_code():
    remote = TestClient(app, headers={"X-SC-CSRF": "1"}, client=("192.168.0.50", 50000))
    assert remote.get("/api/auth/status").json()["setup_code_required"] is True
    denied = remote.post("/api/auth/setup", json={"username": "intruso", "password": PASSWORD, "setup_code": "000000x"})
    assert denied.status_code == 403

    from app.security import get_setup_code

    ok = remote.post("/api/auth/setup", json={"username": "dono", "password": PASSWORD, "setup_code": get_setup_code()})
    assert ok.status_code == 201


def test_protected_routes_require_login(client):
    assert client.get("/api/people").status_code == 401
    assert client.get("/api/dashboard").status_code == 401
    assert client.get("/api/ai/status").status_code == 401


def test_login_logout_and_wrong_password(auth_client):
    auth_client.post("/api/auth/logout")
    assert auth_client.get("/api/people").status_code == 401

    wrong = auth_client.post("/api/auth/login", json={"username": "dono", "password": "errada"})
    assert wrong.status_code == 401
    ok = auth_client.post("/api/auth/login", json={"username": "DONO", "password": PASSWORD})
    assert ok.status_code == 200
    assert auth_client.get("/api/people").status_code == 200


def test_login_rate_limit(auth_client):
    auth_client.post("/api/auth/logout")
    for _ in range(5):
        auth_client.post("/api/auth/login", json={"username": "dono", "password": "errada"})
    blocked = auth_client.post("/api/auth/login", json={"username": "dono", "password": PASSWORD})
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers


def test_csrf_header_required(auth_client):
    no_header = TestClient(app, cookies=auth_client.cookies)
    response = no_header.post("/api/people", json={"name": "Teste"})
    assert response.status_code == 403
    # Origem de outro site é bloqueada mesmo com o cabeçalho.
    evil = auth_client.post("/api/people", json={"name": "Teste"}, headers={"Origin": "https://malicioso.example"})
    assert evil.status_code == 403
    same = auth_client.post("/api/people", json={"name": "Teste"}, headers={"Origin": "http://testserver"})
    assert same.status_code == 201


def test_password_change_revokes_other_sessions(auth_client):
    other = TestClient(app, headers={"X-SC-CSRF": "1"})
    assert other.post("/api/auth/login", json={"username": "dono", "password": PASSWORD}).status_code == 200
    assert len(auth_client.get("/api/auth/sessions").json()) == 2

    bad = auth_client.post("/api/auth/password", json={"current_password": "x", "new_password": "nova-senha-123"})
    assert bad.status_code == 400
    ok = auth_client.post("/api/auth/password", json={"current_password": PASSWORD, "new_password": "nova-senha-123"})
    assert ok.status_code == 200
    assert other.get("/api/people").status_code == 401
    assert auth_client.get("/api/people").status_code == 200


def test_security_headers(client):
    response = client.get("/api/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
    assert response.headers["cache-control"] == "no-store"
