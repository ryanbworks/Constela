"""Criação da conta, login, logout, troca de senha e gestão de sessões."""

from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db, utcnow
from app.deps import AuthContext, client_ip, load_session, require_auth
from app.models import User, UserSession
from app.schemas.auth import AuthStatus, LoginRequest, PasswordChange, SessionOut, SetupRequest, UserOut
from app.schemas.common import OkResponse
from app.security import (
    SESSION_COOKIE,
    clear_setup_code,
    dummy_verify,
    get_setup_code,
    hash_password,
    hash_token,
    is_loopback,
    login_limiter,
    new_session_token,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["autenticação"])


def _has_user(db: Session) -> bool:
    return (db.scalar(select(func.count()).select_from(User)) or 0) > 0


def _cookie_secure(request: Request) -> bool:
    mode = get_settings().cookie_secure
    if mode in ("true", "1", "yes"):
        return True
    if mode in ("false", "0", "no"):
        return False
    return request.url.scheme == "https"


def _start_session(db: Session, user: User, request: Request, response: Response) -> None:
    settings = get_settings()
    token = new_session_token()
    lifetime = timedelta(days=settings.session_days)
    db.add(
        UserSession(
            token_hash=hash_token(token),
            user_id=user.id,
            user_agent=(request.headers.get("user-agent") or "")[:300] or None,
            ip=client_ip(request),
            expires_at=utcnow() + lifetime,
        )
    )
    db.commit()
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=int(lifetime.total_seconds()),
        httponly=True,
        samesite="lax",
        secure=_cookie_secure(request),
        path="/",
    )


@router.get("/status", response_model=AuthStatus)
def auth_status(request: Request, db: Session = Depends(get_db)) -> AuthStatus:
    setup_required = not _has_user(db)
    session = None if setup_required else load_session(db, request.cookies.get(SESSION_COOKIE))
    return AuthStatus(
        setup_required=setup_required,
        setup_code_required=setup_required and not is_loopback(client_ip(request)),
        authenticated=session is not None,
        user=UserOut.model_validate(session.user) if session else None,
    )


@router.post("/setup", response_model=UserOut, status_code=201)
def setup(body: SetupRequest, request: Request, response: Response, db: Session = Depends(get_db)) -> UserOut:
    if _has_user(db):
        raise HTTPException(status.HTTP_409_CONFLICT, "A conta já foi criada. Faça login.")
    ip = client_ip(request) or "?"
    if not is_loopback(ip):
        retry = login_limiter.retry_after(f"setup:{ip}")
        if retry:
            raise HTTPException(429, f"Muitas tentativas. Aguarde {retry} segundos.", headers={"Retry-After": str(retry)})
        if (body.setup_code or "").strip() != get_setup_code():
            login_limiter.failure(f"setup:{ip}")
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Código de configuração inválido. Ele aparece no terminal do servidor.",
            )
    user = User(username=body.username.strip(), password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    clear_setup_code()
    _start_session(db, user, request, response)
    return UserOut.model_validate(user)


@router.post("/login", response_model=UserOut)
def login(body: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)) -> UserOut:
    key = client_ip(request) or "?"
    retry = login_limiter.retry_after(key)
    if retry:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Muitas tentativas de login. Aguarde {retry} segundos.",
            headers={"Retry-After": str(retry)},
        )
    user = db.scalar(select(User).where(func.lower(User.username) == body.username.strip().lower()))
    if user is None:
        dummy_verify(body.password)
        ok = False
    else:
        ok = verify_password(body.password, user.password_hash)
    if not ok:
        login_limiter.failure(key)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuário ou senha incorretos.")
    login_limiter.success(key)
    # Remove sessões expiradas deste usuário.
    for old in list(user.sessions):
        if old.expires_at <= utcnow():
            db.delete(old)
    _start_session(db, user, request, response)
    return UserOut.model_validate(user)


@router.post("/logout", response_model=OkResponse)
def logout(request: Request, response: Response, db: Session = Depends(get_db)) -> OkResponse:
    session = load_session(db, request.cookies.get(SESSION_COOKIE))
    if session:
        db.delete(session)
        db.commit()
    response.delete_cookie(SESSION_COOKIE, path="/")
    return OkResponse()


@router.post("/password", response_model=OkResponse)
def change_password(
    body: PasswordChange, auth: AuthContext = Depends(require_auth), db: Session = Depends(get_db)
) -> OkResponse:
    if not verify_password(body.current_password, auth.user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Senha atual incorreta.")
    auth.user.password_hash = hash_password(body.new_password)
    auth.user.password_changed_at = utcnow()
    # Encerra todas as outras sessões: dispositivos antigos precisam entrar de novo.
    for session in list(auth.user.sessions):
        if session.id != auth.session.id:
            db.delete(session)
    db.commit()
    return OkResponse()


@router.get("/sessions", response_model=list[SessionOut])
def list_sessions(auth: AuthContext = Depends(require_auth), db: Session = Depends(get_db)) -> list[SessionOut]:
    sessions = db.scalars(
        select(UserSession)
        .where(UserSession.user_id == auth.user.id, UserSession.expires_at > utcnow())
        .order_by(UserSession.last_seen_at.desc())
    ).all()
    return [
        SessionOut(
            id=s.id,
            user_agent=s.user_agent,
            ip=s.ip,
            created_at=s.created_at,
            last_seen_at=s.last_seen_at,
            expires_at=s.expires_at,
            current=s.id == auth.session.id,
        )
        for s in sessions
    ]


@router.delete("/sessions/{session_id}", response_model=OkResponse)
def revoke_session(
    session_id: str, auth: AuthContext = Depends(require_auth), db: Session = Depends(get_db)
) -> OkResponse:
    session = db.get(UserSession, session_id)
    if session is None or session.user_id != auth.user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sessão não encontrada.")
    db.delete(session)
    db.commit()
    return OkResponse()
