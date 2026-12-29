from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import Session as AuthSession
from app.models import User, as_utc
from app.rbac import Capability, has_capability
from app.security import hash_session_token

settings = get_settings()


def client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host
    return None


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(settings.session_cookie_name)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    session = db.get(AuthSession, hash_session_token(token))
    now = datetime.now(timezone.utc)
    if session is None or as_utc(session.expires_at) <= now:
        if session is not None:
            db.delete(session)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    user = db.get(User, session.user_id)
    if user is None:
        db.delete(session)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    return user


def get_active_user(user: User = Depends(get_current_user)) -> User:
    if user.must_change_password:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Password change required")
    return user


def current_session_id(request: Request) -> str:
    return hash_session_token(request.cookies.get(settings.session_cookie_name) or "")


def require_capability(capability: Capability):
    def _dependency(user: User = Depends(get_active_user)) -> User:
        if not has_capability(user.role, capability):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return user

    return _dependency
