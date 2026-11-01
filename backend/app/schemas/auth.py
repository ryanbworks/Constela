"""Esquemas de autenticação."""

from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.schemas.common import Schema
from app.security import MIN_PASSWORD_LENGTH


class SetupRequest(Schema):
    username: str = Field(min_length=2, max_length=64, pattern=r"^[A-Za-z0-9_.\-@]+$")
    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=256)
    setup_code: str | None = Field(None, max_length=20)


class LoginRequest(Schema):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class PasswordChange(Schema):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=256)


class UserOut(Schema):
    id: str
    username: str
    created_at: datetime


class AuthStatus(Schema):
    setup_required: bool
    # Verdadeiro quando a conta pode ser criada sem código (acesso pelo próprio servidor).
    setup_code_required: bool
    authenticated: bool
    user: UserOut | None = None


class SessionOut(Schema):
    id: str
    user_agent: str | None
    ip: str | None
    created_at: datetime
    last_seen_at: datetime
    expires_at: datetime
    current: bool
