from __future__ import annotations

import asyncio
from datetime import datetime, timezone

from app.config import get_settings
from app.docker_ctl import ContainerSnapshot
from app.minecraft import MinecraftPing

settings = get_settings()


class OperationInProgress(Exception):
    pass


class ServerControl:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self.current: str | None = None

    @property
    def overlay_state(self) -> str | None:
        mapping = {
            "start": "STARTING",
            "stop": "STOPPING",
            "restart": "RESTARTING",
        }
        if self.current is None:
            return None
        return mapping.get(self.current)

    async def run(self, operation: str, worker) -> None:
        if self._lock.locked():
            raise OperationInProgress("A server operation is already in progress")
        async with self._lock:
            self.current = operation
            try:
                await asyncio.to_thread(worker)
            finally:
                self.current = None


control = ServerControl()


def derive_state(
    docker_snap: ContainerSnapshot,
    ping: MinecraftPing | None,
    overlay: str | None,
) -> str:
    if overlay:
        return overlay
    if docker_snap.status == "error":
        return "ERROR"
    if not docker_snap.running:
        return "OFFLINE"
    if ping is not None and ping.online:
        return "ONLINE"
    return "STARTING"


def isoformat(value: datetime | None = None) -> str:
    current = value or datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    return current.astimezone(timezone.utc).isoformat()
