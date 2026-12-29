from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.audit import write_audit
from app.config import get_settings
from app.database import get_db
from app.deps import client_ip, get_current_user
from app.models import Session as AuthSession
from app.models import User
from app.rbac import capabilities_for
from app.rate_limit import SlidingWindowLimiter
from app.schemas import LoginRequest, MeResponse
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
    return MeResponse(
        id=user.id,
        username=user.username,
        role=user.role,
        capabilities=sorted(capabilities_for(user.role), key=lambda item: item.value),
    )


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
    return MeResponse(
        id=user.id,
        username=user.username,
        role=user.role,
        capabilities=sorted(capabilities_for(user.role), key=lambda item: item.value),
    )
