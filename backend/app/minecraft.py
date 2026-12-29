from __future__ import annotations

from dataclasses import dataclass

from mcstatus import JavaServer
from rcon.source import Client

from app.config import get_settings

settings = get_settings()


@dataclass
class PingPlayer:
    name: str
    uuid: str | None = None


@dataclass
class MinecraftPing:
    online: bool
    players_online: int = 0
    players_max: int = 0
    players: list[PingPlayer] | None = None
    latency_ms: float | None = None
    error: str | None = None


def ping_minecraft() -> MinecraftPing:
    try:
        server = JavaServer.lookup(f"{settings.minecraft_host}:{settings.minecraft_port}", timeout=3)
        status = server.status()
    except Exception as exc:  # noqa: BLE001 - unreachable Minecraft is a normal state
        return MinecraftPing(online=False, error=str(exc))

    sample: list[PingPlayer] = []
    if status.players.sample:
        for player in status.players.sample:
            uuid = getattr(player, "id", None) or getattr(player, "uuid", None)
            sample.append(PingPlayer(name=player.name, uuid=str(uuid) if uuid else None))

    return MinecraftPing(
        online=True,
        players_online=status.players.online,
        players_max=status.players.max,
        players=sample,
        latency_ms=round(float(status.latency), 1),
    )


def send_rcon_command(command: str) -> str:
    cleaned = command.strip()
    if cleaned.startswith("/"):
        cleaned = cleaned[1:]
    if not cleaned:
        raise ValueError("Command must not be empty")
    if "\n" in cleaned or "\r" in cleaned:
        raise ValueError("Command must be a single line")

    with Client(settings.rcon_host, settings.rcon_port, passwd=settings.rcon_password, timeout=10) as client:
        response = client.run(cleaned)
    return response or ""
