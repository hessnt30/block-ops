from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone

from app.config import get_settings
from app.control import control, derive_state, isoformat
from app.database import SessionLocal
from app.docker_ctl import inspect_minecraft
from app.minecraft import MinecraftPing, ping_minecraft
from app.models import SessionEndReason
from app.players import (
    LivePlayer,
    close_open_sessions,
    reconcile_on_startup,
    session_seconds,
    sync_online_players,
)
from app.schemas import OnlinePlayer, ServerStatusResponse

logger = logging.getLogger(__name__)
settings = get_settings()


@dataclass
class StatusCache:
    state: str = "OFFLINE"
    docker_running: bool = False
    docker_state: str = "unknown"
    minecraft_online: bool = False
    players_online: int = 0
    players_max: int = 0
    players: list[LivePlayer] = field(default_factory=list)
    latency_ms: float | None = None
    uptime_seconds: int | None = None
    last_checked: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    message: str | None = None

    def to_response(self) -> ServerStatusResponse:
        now = datetime.now(timezone.utc)
        overlay = control.overlay_state
        return ServerStatusResponse(
            state=overlay or self.state,
            docker_running=self.docker_running,
            docker_state=self.docker_state,
            minecraft_online=self.minecraft_online,
            players_online=self.players_online,
            players_max=self.players_max,
            players=[
                OnlinePlayer(
                    id=player.id,
                    username=player.username,
                    uuid=player.uuid,
                    session_seconds=session_seconds(player.joined_at, now),
                )
                for player in self.players
            ],
            latency_ms=self.latency_ms,
            uptime_seconds=self.uptime_seconds,
            last_checked=isoformat(self.last_checked),
            message=self.message,
        )


status_cache = StatusCache()
_monitor_task: asyncio.Task | None = None
_was_minecraft_online = False
_startup_reconciled = False


def get_status() -> ServerStatusResponse:
    return status_cache.to_response()


def _apply_tick(
    docker_snap,
    ping: MinecraftPing | None,
    live_players: list[LivePlayer],
) -> None:
    global _was_minecraft_online
    status_cache.docker_running = docker_snap.running
    status_cache.docker_state = docker_snap.status
    status_cache.minecraft_online = bool(ping and ping.online)
    status_cache.players_online = ping.players_online if ping and ping.online else 0
    status_cache.players_max = ping.players_max if ping and ping.online else 0
    status_cache.players = live_players if status_cache.minecraft_online else []
    status_cache.latency_ms = ping.latency_ms if ping and ping.online else None
    status_cache.uptime_seconds = docker_snap.uptime_seconds
    status_cache.last_checked = datetime.now(timezone.utc)
    status_cache.message = docker_snap.error or (ping.error if ping and not ping.online else None)
    status_cache.state = derive_state(docker_snap, ping, control.overlay_state)
    _was_minecraft_online = status_cache.minecraft_online


def _tick_once() -> None:
    global _startup_reconciled
    docker_snap = inspect_minecraft()
    ping = ping_minecraft() if docker_snap.running else MinecraftPing(online=False)

    db = SessionLocal()
    try:
        live_players: list[LivePlayer] = []
        names_hidden = bool(ping.online and ping.players is None and ping.players_online > 0)
        if not _startup_reconciled:
            if names_hidden:
                live_players = []
            else:
                result = reconcile_on_startup(db, ping.players if ping.online else None)
                live_players = result.live_players
            _startup_reconciled = True
        elif ping.online:
            if ping.players is None and ping.players_online > 0:
                live_players = list(status_cache.players)
            else:
                result = sync_online_players(db, ping.players or [])
                live_players = result.live_players
        elif _was_minecraft_online:
            reason = (
                SessionEndReason.SERVER_STOP
                if control.current in {"stop", "restart"}
                else SessionEndReason.SERVER_OFFLINE
            )
            close_open_sessions(db, reason)
        db.commit()
        _apply_tick(docker_snap, ping, live_players)
    except Exception:
        db.rollback()
        logger.exception("Minecraft monitor tick failed")
        status_cache.state = "ERROR"
        status_cache.message = "Monitor tick failed"
        status_cache.last_checked = datetime.now(timezone.utc)
        raise
    finally:
        db.close()


async def _loop() -> None:
    while True:
        try:
            await asyncio.to_thread(_tick_once)
        except Exception:
            logger.exception("Monitor loop error")
        await asyncio.sleep(settings.monitor_interval_seconds)


async def start_monitor() -> None:
    global _monitor_task
    if _monitor_task is None or _monitor_task.done():
        _monitor_task = asyncio.create_task(_loop())
        logger.info("Minecraft monitor started")


async def stop_monitor() -> None:
    global _monitor_task
    if _monitor_task is not None:
        _monitor_task.cancel()
        try:
            await _monitor_task
        except asyncio.CancelledError:
            pass
        _monitor_task = None
