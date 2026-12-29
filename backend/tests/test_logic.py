import unittest
from datetime import timedelta

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.models import Base, MinecraftPlayer, PlayerSession, SessionEndReason, utcnow
from app.minecraft import PingPlayer
from app.players import close_open_sessions, reconcile_on_startup, sync_online_players
from app.rbac import Capability, has_capability
from app.models import Role
from app.schemas import ServerStatusResponse
from app.security import hash_password, verify_password


class RbacTests(unittest.TestCase):
    def test_viewer_cannot_control(self) -> None:
        self.assertTrue(has_capability(Role.VIEWER, Capability.VIEW_SERVER))
        self.assertFalse(has_capability(Role.VIEWER, Capability.CONTROL_SERVER))
        self.assertFalse(has_capability(Role.VIEWER, Capability.SEND_COMMAND))

    def test_moderator_can_control_but_not_command(self) -> None:
        self.assertTrue(has_capability(Role.MODERATOR, Capability.CONTROL_SERVER))
        self.assertFalse(has_capability(Role.MODERATOR, Capability.SEND_COMMAND))

    def test_admin_has_everything(self) -> None:
        self.assertTrue(has_capability(Role.ADMIN, Capability.SEND_COMMAND))
        self.assertTrue(has_capability(Role.ADMIN, Capability.MANAGE_USERS))
        self.assertTrue(has_capability(Role.ADMIN, Capability.VIEW_AUDIT))


class PasswordTests(unittest.TestCase):
    def test_argon2_roundtrip(self) -> None:
        hashed = hash_password("correct-horse")
        self.assertNotIn("correct-horse", hashed)
        self.assertTrue(verify_password("correct-horse", hashed))
        self.assertFalse(verify_password("wrong", hashed))


class PlayerTrackingTests(unittest.TestCase):
    def setUp(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        self.Session = sessionmaker(bind=engine)

    def test_join_then_leave(self) -> None:
        with self.Session() as db:
            sync_online_players(db, [PingPlayer(name="Steve", uuid="u-1")])
            db.commit()
            open_sessions = db.scalars(select(PlayerSession).where(PlayerSession.left_at.is_(None))).all()
            self.assertEqual(len(open_sessions), 1)

            sync_online_players(db, [])
            db.commit()
            session = db.scalars(select(PlayerSession)).one()
            self.assertIsNotNone(session.left_at)
            self.assertEqual(session.end_reason, SessionEndReason.NORMAL.value)

    def test_reconcile_stale_open_session(self) -> None:
        with self.Session() as db:
            player = MinecraftPlayer(current_username="Nick", uuid="u-nick")
            db.add(player)
            db.flush()
            db.add(
                PlayerSession(
                    player_id=player.id,
                    joined_at=utcnow() - timedelta(hours=2),
                )
            )
            db.commit()

            reconcile_on_startup(db, [])
            db.commit()
            session = db.scalars(select(PlayerSession)).one()
            self.assertEqual(session.end_reason, SessionEndReason.RECONCILED.value)

    def test_startup_keeps_still_online_player(self) -> None:
        with self.Session() as db:
            sync_online_players(db, [PingPlayer(name="Bob", uuid="u-bob")])
            db.commit()
            reconcile_on_startup(db, [PingPlayer(name="Bob", uuid="u-bob")])
            db.commit()
            open_sessions = db.scalars(select(PlayerSession).where(PlayerSession.left_at.is_(None))).all()
            self.assertEqual(len(open_sessions), 1)

    def test_server_offline_closes_everyone(self) -> None:
        with self.Session() as db:
            sync_online_players(db, [PingPlayer(name="Ada")])
            db.commit()
            close_open_sessions(db, SessionEndReason.SERVER_OFFLINE)
            db.commit()
            session = db.scalars(select(PlayerSession)).one()
            self.assertEqual(session.end_reason, SessionEndReason.SERVER_OFFLINE.value)


class SchemaTests(unittest.TestCase):
    def test_status_uses_camel_case(self) -> None:
        payload = ServerStatusResponse(
            state="ONLINE",
            docker_running=True,
            docker_state="running",
            minecraft_online=True,
            players_online=1,
            players_max=10,
            players=[],
            last_checked="2026-10-05T00:00:00+00:00",
        )
        dumped = payload.model_dump(by_alias=True)
        self.assertIn("dockerRunning", dumped)
        self.assertIn("minecraftOnline", dumped)


if __name__ == "__main__":
    unittest.main()
