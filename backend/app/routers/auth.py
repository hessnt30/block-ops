from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import accounts
from app.accounts import AccountError, replace_temporary_password, uses_builtin_password
from app.audit import write_audit
from app.config import get_settings
from app.control import isoformat
from app.database import get_db
from app.deps import client_ip, current_session_id, get_active_user, get_current_user
from app.models import Session as AuthSession
from app.models import User
from app.rbac import capabilities_for
from app.rate_limit import SlidingWindowLimiter
from app.schemas import (
    ChangePasswordRequest,
    LoginRequest,
    MeResponse,
    RenameRequest,
    SessionInfo,
    SetupResponse,
)
from app.security import (
    clear_session_cookie,
    create_session,
    hash_session_token,
    set_session_cookie,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()
login_limiter = SlidingWindowLimiter(settings.login_rate_limit, settings.login_rate_window_seconds)
password_limiter = SlidingWindowLimiter(settings.login_rate_limit, settings.login_rate_window_seconds)


def _me(user: User) -> MeResponse:
    pending = bool(user.must_change_password)
    return MeResponse(
        id=user.id,
        username=user.username,
        role=user.role,
        capabilities=[] if pending else sorted(capabilities_for(user.role), key=lambda item: item.value),
        must_change_password=pending,
        created_at=isoformat(user.created_at),
    )


@router.get("/setup", response_model=SetupResponse)
def setup_status(db: Session = Depends(get_db)) -> SetupResponse:
    return SetupResponse(default_credentials_active=uses_builtin_password(db))


@router.post("/change-password", response_model=MeResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MeResponse:
    ip = client_ip(request)
    if user.must_change_password:
        try:
            replace_temporary_password(db, user, payload.new_password)
        except AccountError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        token = create_session(db, user, ip, request.headers.get("user-agent"))
        set_session_cookie(response, token)
    else:
        key = str(user.id)
        if password_limiter.blocked(key):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many attempts. Wait a few minutes and try again",
            )
        current = payload.current_password or ""
        if not verify_password(current, user.password_hash):
            password_limiter.allow(key)
            write_audit(db, "PASSWORD_CHANGE_FAILURE", user_id=user.id, ip_address=ip)
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
        try:
            accounts.change_password(db, user, current, payload.new_password, keep=current_session_id(request))
        except AccountError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    write_audit(db, "PASSWORD_CHANGED", user_id=user.id, ip_address=ip)
    return _me(user)


@router.post("/username", response_model=MeResponse)
def change_username(
    payload: RenameRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_active_user),
) -> MeResponse:
    try:
        previous = accounts.rename_user(db, user, payload.username)
    except AccountError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    if previous != user.username:
        write_audit(
            db,
            "USERNAME_CHANGED",
            user_id=user.id,
            ip_address=client_ip(request),
            metadata={"from": previous, "to": user.username},
        )
    return _me(user)


@router.get("/sessions", response_model=list[SessionInfo])
def list_sessions(
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_active_user),
) -> list[SessionInfo]:
    current = current_session_id(request)
    items = [
        SessionInfo(
            id=accounts.public_session_id(row.id),
            current=row.id == current,
            created_at=isoformat(row.created_at),
            expires_at=isoformat(row.expires_at),
            ip_address=row.ip_address,
            user_agent=row.user_agent,
        )
        for row in accounts.active_sessions(db, user)
    ]
    return sorted(items, key=lambda item: not item.current)


@router.post("/sessions/{session_id}/revoke")
def revoke_session(
    session_id: str,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_active_user),
) -> dict[str, str]:
    for row in accounts.active_sessions(db, user):
        if accounts.public_session_id(row.id) == session_id and row.id != current_session_id(request):
            db.delete(row)
            write_audit(db, "SESSION_REVOKED", user_id=user.id, ip_address=client_ip(request))
            return {"status": "ok"}
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")


@router.post("/sessions/revoke-others")
def revoke_other_sessions(
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_active_user),
) -> dict[str, str]:
    accounts.revoke_sessions(db, user, keep=current_session_id(request))
    write_audit(db, "SESSIONS_REVOKED", user_id=user.id, ip_address=client_ip(request))
    return {"status": "ok"}


@router.post("/login", response_model=MeResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> MeResponse:
    ip = client_ip(request)
    if not login_limiter.allow(ip or "unknown"):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Too many login attempts")

    user = db.scalar(select(User).where(User.username == payload.username))
    if user is None or not verify_password(payload.password, user.password_hash):
        write_audit(
            db,
            "LOGIN_FAILURE",
            ip_address=ip,
            metadata={"username": payload.username},
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid username or password")

    token = create_session(db, user, ip, request.headers.get("user-agent"))
    set_session_cookie(response, token)
    write_audit(db, "LOGIN_SUCCESS", user_id=user.id, ip_address=ip)
    return _me(user)


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, str]:
    token = request.cookies.get(settings.session_cookie_name)
    if token:
        session = db.get(AuthSession, hash_session_token(token))
        if session:
            db.delete(session)
    clear_session_cookie(response)
    write_audit(db, "LOGOUT", user_id=user.id, ip_address=client_ip(request))
    return {"status": "ok"}


@router.get("/me", response_model=MeResponse)
def me(user: User = Depends(get_current_user)) -> MeResponse:
    return _me(user)
