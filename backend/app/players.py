from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import MinecraftPlayer, PlayerSession, SessionEndReason, as_utc, utcnow
from app.minecraft import PingPlayer


@dataclass
class LivePlayer:
    id: int
    username: str
    uuid: str | None
    joined_at: datetime


@dataclass
class PlayerDiffResult:
    live_players: list[LivePlayer] = field(default_factory=list)
    changed: bool = False


def _player_key(uuid: str | None, username: str) -> str:
    return f"uuid:{uuid}" if uuid else f"name:{username.lower()}"


def _find_player(db: Session, ping: PingPlayer) -> MinecraftPlayer | None:
    if ping.uuid:
        found = db.scalar(select(MinecraftPlayer).where(MinecraftPlayer.uuid == ping.uuid))
        if found:
            return found
    return db.scalar(
        select(MinecraftPlayer).where(MinecraftPlayer.current_username == ping.name)
    )


def _open_session(db: Session, player: MinecraftPlayer) -> PlayerSession | None:
    return db.scalar(
        select(PlayerSession)
        .where(PlayerSession.player_id == player.id, PlayerSession.left_at.is_(None))
        .order_by(PlayerSession.joined_at.desc())
    )


def _ensure_player(db: Session, ping: PingPlayer) -> MinecraftPlayer:
    player = _find_player(db, ping)
    now = utcnow()
    if player is None:
        player = MinecraftPlayer(
            uuid=ping.uuid,
            current_username=ping.name,
            first_seen_at=now,
            last_seen_at=now,
        )
        db.add(player)
        db.flush()
        return player

    player.current_username = ping.name
    if ping.uuid and player.uuid is None:
        player.uuid = ping.uuid
    return player


def close_open_sessions(db: Session, reason: SessionEndReason) -> bool:
    now = utcnow()
    open_sessions = db.scalars(select(PlayerSession).where(PlayerSession.left_at.is_(None))).all()
    if not open_sessions:
        return False
    for session in open_sessions:
        session.left_at = now
        session.end_reason = reason.value
        session.player.last_seen_at = now
    db.flush()
    return True


def sync_online_players(
    db: Session,
    current: list[PingPlayer],
    *,
    leave_reason: SessionEndReason = SessionEndReason.NORMAL,
) -> PlayerDiffResult:
    now = utcnow()
    result = PlayerDiffResult()
    current_by_key = {_player_key(player.uuid, player.name): player for player in current}

    open_sessions = db.scalars(select(PlayerSession).where(PlayerSession.left_at.is_(None))).all()
    still_open: dict[int, PlayerSession] = {}
    for session in open_sessions:
        player = session.player
        key = _player_key(player.uuid, player.current_username)
        if key in current_by_key:
            still_open[player.id] = session
        else:
            session.left_at = now
            session.end_reason = leave_reason.value
            player.last_seen_at = now
            result.changed = True

    for ping in current:
        player = _ensure_player(db, ping)
        session = still_open.get(player.id) or _open_session(db, player)
        if session is None:
            session = PlayerSession(player_id=player.id, joined_at=now)
            db.add(session)
            db.flush()
            result.changed = True
        result.live_players.append(
            LivePlayer(
                id=player.id,
                username=player.current_username,
                uuid=player.uuid,
                joined_at=session.joined_at,
            )
        )

    return result


def reconcile_on_startup(
    db: Session,
    current: list[PingPlayer] | None,
) -> PlayerDiffResult:
    if current is None:
        close_open_sessions(db, SessionEndReason.RECONCILED)
        return PlayerDiffResult()
    return sync_online_players(db, current, leave_reason=SessionEndReason.RECONCILED)


def session_seconds(joined_at: datetime, now: datetime | None = None) -> int:
    current = as_utc(now or utcnow())
    return max(0, int((current - as_utc(joined_at)).total_seconds()))
