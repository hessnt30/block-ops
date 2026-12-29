import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker

from app import accounts
from app.accounts import (
    BUILTIN_ADMIN_PASSWORD,
    PasswordChangeError,
    replace_temporary_password,
    seed_default_admin,
    uses_builtin_password,
)
from app.database import migrate
from app.deps import get_active_user, require_capability
from app.models import Base, Role, User, enable_sqlite_pragmas
from app.models import Session as AuthSession
from app.rbac import Capability
from app.audit import write_audit
from app.models import AuditLog
from app.security import create_session, hash_password, hash_session_token, verify_password


class DefaultAdminTests(unittest.TestCase):
    def setUp(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        enable_sqlite_pragmas(engine)
        Base.metadata.create_all(engine)
        self.db = sessionmaker(bind=engine, autoflush=False)()
        self.addCleanup(engine.dispose)
        self.addCleanup(self.db.close)

    def test_seeds_once_into_empty_database(self) -> None:
        user = seed_default_admin(self.db, BUILTIN_ADMIN_PASSWORD)
        self.db.commit()
        self.assertEqual(user.username, "admin")
        self.assertEqual(user.role, Role.ADMIN)
        self.assertTrue(user.must_change_password)
        self.assertTrue(uses_builtin_password(self.db))
        self.assertIsNone(seed_default_admin(self.db, BUILTIN_ADMIN_PASSWORD))

    def test_does_not_seed_when_users_exist(self) -> None:
        self.db.add(User(username="owner", password_hash=hash_password("owner-pass"), role=Role.ADMIN))
        self.db.commit()
        self.assertIsNone(seed_default_admin(self.db, BUILTIN_ADMIN_PASSWORD))
        self.assertFalse(uses_builtin_password(self.db))

    def test_empty_password_disables_seeding(self) -> None:
        self.assertIsNone(seed_default_admin(self.db, ""))

    def test_custom_password_is_not_advertised(self) -> None:
        seed_default_admin(self.db, "custom-temp")
        self.db.commit()
        self.assertFalse(uses_builtin_password(self.db))

    def test_access_is_blocked_until_password_changes(self) -> None:
        capability = require_capability(Capability.VIEW_SERVER)

        def check(account: User) -> User:
            return capability(get_active_user(account))

        user = seed_default_admin(self.db, BUILTIN_ADMIN_PASSWORD)
        create_session(self.db, user, None, None)
        self.db.commit()

        with self.assertRaises(HTTPException) as caught:
            check(user)
        self.assertEqual(caught.exception.status_code, 403)

        replace_temporary_password(self.db, user, "a-new-password")
        self.db.commit()
        self.assertIs(check(user), user)
        self.assertTrue(verify_password("a-new-password", user.password_hash))
        self.assertEqual(self.db.scalars(select(AuthSession)).all(), [])
        self.assertFalse(uses_builtin_password(self.db))

    def test_rejects_invalid_changes(self) -> None:
        user = seed_default_admin(self.db, "custom-temp")
        self.db.commit()
        for bad in ("short", "custom-temp", BUILTIN_ADMIN_PASSWORD):
            with self.assertRaises(PasswordChangeError):
                replace_temporary_password(self.db, user, bad)
        replace_temporary_password(self.db, user, "a-new-password")
        with self.assertRaises(PasswordChangeError):
            replace_temporary_password(self.db, user, "another-password")


class UserManagementTests(unittest.TestCase):
    def setUp(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        enable_sqlite_pragmas(engine)
        Base.metadata.create_all(engine)
        self.db = sessionmaker(bind=engine, autoflush=False)()
        self.addCleanup(engine.dispose)
        self.addCleanup(self.db.close)
        self.admin = User(username="owner", password_hash=hash_password("owner-pass"), role=Role.ADMIN)
        self.db.add(self.admin)
        self.other = accounts.create_managed_user(self.db, "friend", "friend-pass", Role.VIEWER)
        self.db.commit()

    def test_created_user_must_change_password(self) -> None:
        self.assertTrue(self.other.must_change_password)

    def test_rename(self) -> None:
        self.assertEqual(accounts.rename_user(self.db, self.admin, "  boss "), "owner")
        self.assertEqual(self.admin.username, "boss")
        accounts.rename_user(self.db, self.admin, "Boss")
        for bad in ("ab", "has space", "FRIEND"):
            with self.assertRaises(accounts.AccountError):
                accounts.rename_user(self.db, self.admin, bad)

    def test_change_password_keeps_only_current_session(self) -> None:
        keep = hash_session_token(create_session(self.db, self.admin, None, None))
        create_session(self.db, self.admin, None, None)
        with self.assertRaises(PasswordChangeError):
            accounts.change_password(self.db, self.admin, "wrong", "brand-new-pass", keep)
        accounts.change_password(self.db, self.admin, "owner-pass", "brand-new-pass", keep)
        self.assertEqual([row.id for row in accounts.active_sessions(self.db, self.admin)], [keep])
        self.assertTrue(verify_password("brand-new-pass", self.admin.password_hash))

    def test_admin_actions(self) -> None:
        accounts.set_role(self.db, self.admin, self.other, Role.MODERATOR)
        self.assertEqual(self.other.role, Role.MODERATOR)
        replace_temporary_password(self.db, self.other, "chosen-pass")
        create_session(self.db, self.other, None, None)
        accounts.reset_password(self.db, self.admin, self.other, "reset-pass")
        self.assertTrue(self.other.must_change_password)
        self.assertEqual(accounts.active_sessions(self.db, self.other), [])

        write_audit(self.db, "LOGIN_SUCCESS", user_id=self.other.id)
        create_session(self.db, self.other, None, None)
        self.db.commit()
        accounts.delete_user(self.db, self.admin, self.other)
        self.db.commit()
        self.assertEqual(self.db.scalars(select(AuthSession)).all(), [])
        self.assertIsNone(self.db.scalars(select(AuditLog)).one().user_id)

    def test_admin_cannot_target_self(self) -> None:
        with self.assertRaises(accounts.ForbiddenActionError):
            accounts.set_role(self.db, self.admin, self.admin, Role.VIEWER)
        with self.assertRaises(accounts.ForbiddenActionError):
            accounts.reset_password(self.db, self.admin, self.admin, "reset-pass")
        with self.assertRaises(accounts.ForbiddenActionError):
            accounts.delete_user(self.db, self.admin, self.admin)


class MigrationTests(unittest.TestCase):
    def test_adds_column_to_existing_users(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        self.addCleanup(engine.dispose)
        with engine.begin() as connection:
            connection.execute(
                text(
                    "CREATE TABLE users (id INTEGER PRIMARY KEY, username VARCHAR(64), "
                    "password_hash VARCHAR(255), role VARCHAR(9), created_at DATETIME, updated_at DATETIME)"
                )
            )
            connection.execute(
                text("INSERT INTO users VALUES (1, 'owner', 'x', 'ADMIN', '2026-01-01', '2026-01-01')")
            )
        migrate(engine)
        migrate(engine)
        with sessionmaker(bind=engine)() as db:
            user = db.scalars(select(User)).one()
            self.assertFalse(user.must_change_password)
            self.assertIsNone(seed_default_admin(db, BUILTIN_ADMIN_PASSWORD))
