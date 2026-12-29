from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from app.models import Role
from app.rbac import Capability


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
        serialize_by_alias=True,
    )


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class ChangePasswordRequest(CamelModel):
    new_password: str = Field(min_length=1, max_length=256)
    current_password: str | None = Field(default=None, max_length=256)


class RenameRequest(CamelModel):
    username: str = Field(min_length=1, max_length=128)


class SessionInfo(CamelModel):
    id: str
    current: bool
    created_at: str
    expires_at: str
    ip_address: str | None = None
    user_agent: str | None = None


class UserInfo(CamelModel):
    id: int
    username: str
    role: Role
    must_change_password: bool
    created_at: str
    last_login_at: str | None = None


class CreateUserRequest(CamelModel):
    username: str = Field(min_length=1, max_length=128)
    password: str = Field(min_length=1, max_length=256)
    role: Role = Role.VIEWER


class RoleRequest(CamelModel):
    role: Role


class ResetPasswordRequest(CamelModel):
    password: str = Field(min_length=1, max_length=256)


class SetupResponse(CamelModel):
    default_credentials_active: bool


class MeResponse(CamelModel):
    id: int
    username: str
    role: Role
    capabilities: list[Capability]
    must_change_password: bool = False
    created_at: str | None = None


class OnlinePlayer(CamelModel):
    id: int
    username: str
    uuid: str | None = None
    session_seconds: int = 0


class ServerStatusResponse(CamelModel):
    state: str
    docker_running: bool
    docker_state: str
    minecraft_online: bool
    players_online: int
    players_max: int
    players: list[OnlinePlayer]
    latency_ms: float | None = None
    uptime_seconds: int | None = None
    last_checked: str
    message: str | None = None


class CommandRequest(BaseModel):
    command: str = Field(min_length=1, max_length=256)


class CommandResponse(CamelModel):
    command: str
    response: str


class LogsResponse(CamelModel):
    lines: list[str]


class PlayerSummary(CamelModel):
    id: int
    uuid: str | None
    current_username: str
    first_seen_at: str
    last_seen_at: str
    total_playtime_seconds: int
    session_count: int
    online: bool
    current_session_seconds: int | None = None


class PlayerSessionResponse(CamelModel):
    id: int
    joined_at: str
    left_at: str | None
    end_reason: str | None
    duration_seconds: int


class PlayerDetailResponse(PlayerSummary):
    sessions: list[PlayerSessionResponse]


class AuditEntry(CamelModel):
    id: int
    user_id: int | None
    username: str | None
    action: str
    created_at: str
    ip_address: str | None
    metadata: dict | None = None
