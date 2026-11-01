"""Dependências FastAPI: sessão de banco e autenticação."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db, utcnow
from app.models import User, UserSession
from app.security import SESSION_COOKIE, hash_token

# Evita uma escrita no banco a cada requisição só para atualizar "visto por último".
_LAST_SEEN_RESOLUTION = timedelta(minutes=5)


@dataclass
class AuthContext:
    user: User
    session: UserSession


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def load_session(db: Session, token: str | None) -> UserSession | None:
    if not token:
        return None
    session = db.scalar(select(UserSession).where(UserSession.token_hash == hash_token(token)))
    if session is None:
        return None
    if session.expires_at <= utcnow():
        db.delete(session)
        db.commit()
        return None
    return session


def require_auth(request: Request, db: Session = Depends(get_db)) -> AuthContext:
    session = load_session(db, request.cookies.get(SESSION_COOKIE))
    if session is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão expirada ou inválida. Entre novamente.")
    now = utcnow()
    if now - session.last_seen_at > _LAST_SEEN_RESOLUTION:
        session.last_seen_at = now
        db.commit()
    return AuthContext(user=session.user, session=session)
