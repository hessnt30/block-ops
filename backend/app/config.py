from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_ROOT = Path(__file__).resolve().parents[2]
_BACKEND = Path(__file__).resolve().parents[1]
_ENV_FILES = tuple(
    str(path)
    for path in (_ROOT / ".env", _BACKEND / ".env")
    if path.exists()
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=_ENV_FILES, extra="ignore")

    session_secret: str = "change-me-now"
    session_cookie_name: str = "panel_session"
    session_ttl_hours: int = 168
    session_secure: bool = False

    # Temporary password for the admin seeded into an empty database. Empty disables seeding.
    default_admin_password: str = "changeme"

    database_path: str = "./data/panel.db"

    minecraft_container: str = "bettermc"
    minecraft_host: str = "bettermc"
    minecraft_port: int = 25565
    rcon_host: str = "bettermc"
    rcon_port: int = 25575
    rcon_password: str = ""

    panel_docker_host: str = "tcp://docker-proxy:2375"

    allowed_origins: str = "http://localhost:3000"

    monitor_interval_seconds: float = 5.0
    docker_stop_timeout: int = 60
    log_tail_lines: int = 400

    login_rate_limit: int = 5
    login_rate_window_seconds: int = 900

    @property
    def origin_list(self) -> list[str]:
        return [item.strip() for item in self.allowed_origins.split(",") if item.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
