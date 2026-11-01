"""Senhas, tokens de sessão, limite de tentativas de login e código de configuração inicial.

Senhas usam scrypt (biblioteca padrão do Python): função de derivação lenta e que
consome memória, resistente a ataques de força bruta com GPU.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import threading
import time
from collections import defaultdict, deque

from app.config import get_settings

SESSION_COOKIE = "sc_session"
CSRF_HEADER = "x-sc-csrf"

_SCRYPT_N = 2**15
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_MAXMEM = 128 * 1024 * 1024

MIN_PASSWORD_LENGTH = 8


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P, maxmem=_SCRYPT_MAXMEM
    )
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, n, r, p, salt, expected = stored.split("$")
        if algorithm != "scrypt":
            return False
        expected_bytes = base64.b64decode(expected)
        digest = hashlib.scrypt(
            password.encode("utf-8"),
            salt=base64.b64decode(salt),
            n=int(n),
            r=int(r),
            p=int(p),
            maxmem=_SCRYPT_MAXMEM,
            dklen=len(expected_bytes),
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest, expected_bytes)


# Hash de uma senha aleatória, usado para gastar o mesmo tempo quando o usuário não existe.
_DUMMY_HASH: str | None = None


def dummy_verify(password: str) -> None:
    global _DUMMY_HASH
    if _DUMMY_HASH is None:
        _DUMMY_HASH = hash_password(secrets.token_urlsafe(16))
    verify_password(password, _DUMMY_HASH)


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class LoginRateLimiter:
    """Bloqueia um IP após muitas tentativas de login falhas em uma janela de tempo."""

    def __init__(self, max_failures: int = 5, window_seconds: int = 300):
        self.max_failures = max_failures
        self.window = window_seconds
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, key: str, now: float) -> deque[float]:
        attempts = self._failures[key]
        while attempts and now - attempts[0] > self.window:
            attempts.popleft()
        return attempts

    def retry_after(self, key: str) -> int:
        """Segundos até poder tentar de novo (0 = liberado)."""
        now = time.monotonic()
        with self._lock:
            attempts = self._prune(key, now)
            if len(attempts) < self.max_failures:
                return 0
            return max(1, int(self.window - (now - attempts[0])))

    def failure(self, key: str) -> None:
        with self._lock:
            self._failures[key].append(time.monotonic())

    def success(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)

    def reset(self) -> None:
        with self._lock:
            self._failures.clear()


login_limiter = LoginRateLimiter()


def get_setup_code() -> str:
    """Código exigido para criar a conta a partir de outro dispositivo da rede.

    Evita que outra pessoa na mesma rede crie a conta antes do dono. Ele é exibido
    no terminal do servidor e salvo em ``<SC_DATA_DIR>/setup_code.txt``.
    """
    path = get_settings().setup_code_file
    if path.exists():
        code = path.read_text(encoding="utf-8").strip()
        if code:
            return code
    code = f"{secrets.randbelow(10**6):06d}"
    path.write_text(code, encoding="utf-8")
    return code


def clear_setup_code() -> None:
    get_settings().setup_code_file.unlink(missing_ok=True)


def is_loopback(ip: str | None) -> bool:
    return ip in {"127.0.0.1", "::1", "localhost", "testclient"}
