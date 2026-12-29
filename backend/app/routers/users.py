from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import accounts
from app.audit import write_audit
from app.control import isoformat
from app.database import get_db
from app.deps import client_ip, require_capability
from app.models import AuditLog, User
from app.rbac import Capability
from app.schemas import CreateUserRequest, ResetPasswordRequest, RoleRequest, UserInfo

router = APIRouter(prefix="/users", tags=["users"])
require_manager = require_capability(Capability.MANAGE_USERS)


@contextmanager
def _http_errors() -> Iterator[None]:
    try:
        yield
    except accounts.AccountError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


def _last_logins(db: Session) -> dict[int, datetime]:
    rows = db.execute(
        select(AuditLog.user_id, func.max(AuditLog.created_at))
        .where(AuditLog.action == "LOGIN_SUCCESS", AuditLog.user_id.is_not(None))
        .group_by(AuditLog.user_id)
    ).all()
    return {user_id: created for user_id, created in rows}


def _info(user: User, last_login: datetime | None) -> UserInfo:
    return UserInfo(
        id=user.id,
        username=user.username,
        role=user.role,
        must_change_password=bool(user.must_change_password),
        created_at=isoformat(user.created_at),
        last_login_at=isoformat(last_login) if last_login else None,
    )


def _target(db: Session, user_id: int) -> User:
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return target


@router.get("", response_model=list[UserInfo])
def list_users(db: Session = Depends(get_db), _actor: User = Depends(require_manager)) -> list[UserInfo]:
    logins = _last_logins(db)
    users = db.scalars(select(User).order_by(func.lower(User.username))).all()
    return [_info(user, logins.get(user.id)) for user in users]


@router.post("", response_model=UserInfo, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: CreateUserRequest,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_manager),
) -> UserInfo:
    with _http_errors():
        user = accounts.create_managed_user(db, payload.username, payload.password, payload.role)
    write_audit(
        db,
        "USER_CREATED",
        user_id=actor.id,
        ip_address=client_ip(request),
        metadata={"target": user.username, "role": user.role.value},
    )
    return _info(user, None)


@router.post("/{user_id}/role", response_model=UserInfo)
def change_role(
    user_id: int,
    payload: RoleRequest,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_manager),
) -> UserInfo:
    target = _target(db, user_id)
    with _http_errors():
        previous = accounts.set_role(db, actor, target, payload.role)
    write_audit(
        db,
        "ROLE_CHANGED",
        user_id=actor.id,
        ip_address=client_ip(request),
        metadata={"target": target.username, "from": previous.value, "to": target.role.value},
    )
    return _info(target, _last_logins(db).get(target.id))


@router.post("/{user_id}/reset-password", response_model=UserInfo)
def reset_password(
    user_id: int,
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_manager),
) -> UserInfo:
    target = _target(db, user_id)
    with _http_errors():
        accounts.reset_password(db, actor, target, payload.password)
    write_audit(
        db,
        "PASSWORD_RESET",
        user_id=actor.id,
        ip_address=client_ip(request),
        metadata={"target": target.username},
    )
    return _info(target, _last_logins(db).get(target.id))


@router.post("/{user_id}/delete")
def delete_user(
    user_id: int,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_manager),
) -> dict[str, str]:
    target = _target(db, user_id)
    username = target.username
    with _http_errors():
        accounts.delete_user(db, actor, target)
    write_audit(
        db,
        "USER_DELETED",
        user_id=actor.id,
        ip_address=client_ip(request),
        metadata={"target": username},
    )
    return {"status": "ok"}
