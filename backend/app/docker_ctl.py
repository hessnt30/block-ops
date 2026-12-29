from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import datetime, timezone

import docker
from docker.errors import APIError, NotFound

from app.config import get_settings

settings = get_settings()


@dataclass
class ContainerSnapshot:
    exists: bool
    running: bool
    status: str
    started_at: datetime | None = None
    error: str | None = None

    @property
    def uptime_seconds(self) -> int | None:
        if not self.running or self.started_at is None:
            return None
        started = self.started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        return max(0, int((datetime.now(timezone.utc) - started).total_seconds()))


def _client() -> docker.DockerClient:
    return docker.DockerClient(base_url=settings.panel_docker_host)


def inspect_minecraft() -> ContainerSnapshot:
    name = settings.minecraft_container
    client = None
    try:
        client = _client()
        container = client.containers.get(name)
        status = container.status
        raw_started = (container.attrs.get("State") or {}).get("StartedAt")
    except NotFound:
        return ContainerSnapshot(exists=False, running=False, status="not_found")
    except APIError as exc:
        return ContainerSnapshot(exists=False, running=False, status="error", error=str(exc))
    except Exception as exc:  # noqa: BLE001 - Docker/socket failures become ERROR state
        return ContainerSnapshot(exists=False, running=False, status="error", error=str(exc))
    finally:
        if client is not None:
            client.close()

    running = status == "running"
    started_at = None
    if raw_started and running:
        try:
            started_at = datetime.fromisoformat(raw_started.replace("Z", "+00:00"))
        except ValueError:
            started_at = None
    return ContainerSnapshot(
        exists=True,
        running=running,
        status=status,
        started_at=started_at,
    )


def start_minecraft() -> None:
    _operate("start")


def stop_minecraft(timeout: int | None = None) -> None:
    seconds = timeout if timeout is not None else settings.docker_stop_timeout
    if _try_rcon_stop(seconds):
        return
    _operate("stop", timeout=seconds)


def restart_minecraft(timeout: int | None = None) -> None:
    seconds = timeout if timeout is not None else settings.docker_stop_timeout
    if _try_rcon_stop(seconds):
        _operate("start")
        return
    _operate("restart", timeout=seconds)


def _try_rcon_stop(timeout: int) -> bool:
    from app.minecraft import ping_minecraft, send_rcon_command

    try:
        if not ping_minecraft().online:
            return False
        send_rcon_command("stop")
    except Exception:
        return False

    deadline = time.time() + timeout
    while time.time() < deadline:
        if not inspect_minecraft().running:
            return True
        time.sleep(1)
    return False


def _operate(action: str, timeout: int | None = None) -> None:
    client = _client()
    try:
        container = client.containers.get(settings.minecraft_container)
        if action == "start":
            container.start()
        elif action == "stop":
            container.stop(timeout=timeout)
        elif action == "restart":
            container.restart(timeout=timeout)
        else:
            raise ValueError("Unsupported Docker action")
    except NotFound as exc:
        raise RuntimeError(f"Minecraft container '{settings.minecraft_container}' was not found") from exc
    finally:
        client.close()


def recent_logs(tail: int) -> list[str]:
    client = _client()
    try:
        container = client.containers.get(settings.minecraft_container)
        raw = container.logs(tail=tail, timestamps=False)
    except NotFound as exc:
        raise RuntimeError(f"Minecraft container '{settings.minecraft_container}' was not found") from exc
    finally:
        client.close()

    text = raw.decode("utf-8", errors="replace")
    lines = text.splitlines()
    return lines[-tail:]
