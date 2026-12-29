import hashlib
import unicodedata

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.audit import write_audit
from app.models import Role, User, as_utc, utcnow
from app.models import Session as AuthSession
from app.security import hash_password, verify_password

DEFAULT_ADMIN_USERNAME = "admin"
BUILTIN_ADMIN_PASSWORD = "changeme"
MIN_PASSWORD_LENGTH = 8
MIN_USERNAME_LENGTH = 3
MAX_USERNAME_LENGTH = 64


class AccountError(ValueError):
    status_code = 400


class PasswordChangeError(AccountError):
    pass


class UsernameTakenError(AccountError):
    status_code = 409


class ForbiddenActionError(AccountError):
    status_code = 403


def seed_default_admin(db: Session, password: str) -> User | None:
    """Create a temporary admin when the database has no users."""
    if not password or db.scalar(select(User.id).limit(1)) is not None:
        return None
    user = User(
        username=DEFAULT_ADMIN_USERNAME,
        password_hash=hash_password(password),
        role=Role.ADMIN,
        must_change_password=True,
    )
    db.add(user)
    db.flush()
    write_audit(db, "DEFAULT_ADMIN_CREATED", user_id=user.id)
    return user


def pending_default_admin(db: Session) -> User | None:
    return db.scalar(
        select(User).where(
            User.username == DEFAULT_ADMIN_USERNAME,
            User.role == Role.ADMIN,
            User.must_change_password.is_(True),
        )
    )


def unclaimed_default_admin(db: Session) -> User | None:
    """The seeded admin, only while it is the sole account."""
    if db.scalar(select(func.count(User.id))) != 1:
        return None
    return pending_default_admin(db)


def uses_builtin_password(db: Session) -> bool:
    user = pending_default_admin(db)
    return user is not None and verify_password(BUILTIN_ADMIN_PASSWORD, user.password_hash)


def validate_new_password(password: str) -> None:
    if len(password) < MIN_PASSWORD_LENGTH:
        raise PasswordChangeError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters")
    if password == BUILTIN_ADMIN_PASSWORD:
        raise PasswordChangeError("Choose a password that is different from the default")


def revoke_sessions(db: Session, user: User, keep: str | None = None) -> None:
    statement = delete(AuthSession).where(AuthSession.user_id == user.id)
    if keep is not None:
        statement = statement.where(AuthSession.id != keep)
    db.execute(statement)


def active_sessions(db: Session, user: User) -> list[AuthSession]:
    now = utcnow()
    rows = db.scalars(
        select(AuthSession).where(AuthSession.user_id == user.id).order_by(AuthSession.created_at.desc())
    ).all()
    return [row for row in rows if as_utc(row.expires_at) > now]


def public_session_id(session_id: str) -> str:
    """An identifier safe to show in the browser."""
    return hashlib.sha256(f"public:{session_id}".encode("utf-8")).hexdigest()[:24]


def replace_temporary_password(db: Session, user: User, new_password: str) -> None:
    """Set the permanent password and end every session opened with the temporary one."""
    if not user.must_change_password:
        raise PasswordChangeError("This account's password has already been set")
    validate_new_password(new_password)
    if verify_password(new_password, user.password_hash):
        raise PasswordChangeError("Choose a password that is different from the temporary one")

    result = db.execute(
        update(User)
        .where(User.id == user.id, User.must_change_password.is_(True))
        .values(password_hash=hash_password(new_password), must_change_password=False, updated_at=utcnow())
    )
    if result.rowcount != 1:
        raise PasswordChangeError("This account's password has already been set")
    revoke_sessions(db, user)
    db.refresh(user)


def change_password(db: Session, user: User, current_password: str, new_password: str, keep: str) -> None:
    if not verify_password(current_password, user.password_hash):
        raise PasswordChangeError("Current password is incorrect")
    validate_new_password(new_password)
    if new_password == current_password:
        raise PasswordChangeError("Choose a password that is different from your current one")
    user.password_hash = hash_password(new_password)
    revoke_sessions(db, user, keep=keep)
    db.flush()


def clean_username(db: Session, username: str, exclude_id: int | None = None) -> str:
    cleaned = username.strip()
    if not MIN_USERNAME_LENGTH <= len(cleaned) <= MAX_USERNAME_LENGTH:
        raise AccountError(
            f"Username must be between {MIN_USERNAME_LENGTH} and {MAX_USERNAME_LENGTH} characters"
        )
    if any(ch.isspace() or unicodedata.category(ch).startswith("C") for ch in cleaned):
        raise AccountError("Username cannot contain spaces")
    for other_id, other_name in db.execute(select(User.id, User.username)):
        if other_id != exclude_id and other_name.casefold() == cleaned.casefold():
            raise UsernameTakenError("That username is already taken")
    return cleaned


def rename_user(db: Session, user: User, username: str) -> str:
    previous = user.username
    cleaned = clean_username(db, username, exclude_id=user.id)
    user.username = cleaned
    db.flush()
    return previous


def create_managed_user(db: Session, username: str, password: str, role: Role) -> User:
    cleaned = clean_username(db, username)
    validate_new_password(password)
    user = User(username=cleaned, password_hash=hash_password(password), role=role, must_change_password=True)
    db.add(user)
    db.flush()
    return user


def _guard_other(actor: User, target: User) -> None:
    # Admins act only on other accounts here, so the last admin can't lock everyone out.
    if actor.id == target.id:
        raise ForbiddenActionError("You can't do that to your own account")


def set_role(db: Session, actor: User, target: User, role: Role) -> Role:
    _guard_other(actor, target)
    previous = target.role
    target.role = role
    db.flush()
    return previous


def reset_password(db: Session, actor: User, target: User, password: str) -> None:
    _guard_other(actor, target)
    validate_new_password(password)
    target.password_hash = hash_password(password)
    target.must_change_password = True
    revoke_sessions(db, target)
    db.flush()


def delete_user(db: Session, actor: User, target: User) -> None:
    _guard_other(actor, target)
    db.delete(target)
    db.flush()
