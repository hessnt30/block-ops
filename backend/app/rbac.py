from enum import Enum

from app.models import Role


class Capability(str, Enum):
    VIEW_SERVER = "VIEW_SERVER"
    VIEW_LOGS = "VIEW_LOGS"
    VIEW_PLAYERS = "VIEW_PLAYERS"
    CONTROL_SERVER = "CONTROL_SERVER"
    SEND_COMMAND = "SEND_COMMAND"
    MANAGE_USERS = "MANAGE_USERS"
    VIEW_AUDIT = "VIEW_AUDIT"


ROLE_CAPABILITIES: dict[Role, frozenset[Capability]] = {
    Role.VIEWER: frozenset(
        {
            Capability.VIEW_SERVER,
            Capability.VIEW_LOGS,
            Capability.VIEW_PLAYERS,
        }
    ),
    Role.MODERATOR: frozenset(
        {
            Capability.VIEW_SERVER,
            Capability.VIEW_LOGS,
            Capability.VIEW_PLAYERS,
            Capability.CONTROL_SERVER,
        }
    ),
    Role.ADMIN: frozenset(Capability),
}


def capabilities_for(role: Role) -> frozenset[Capability]:
    return ROLE_CAPABILITIES[role]


def has_capability(role: Role, capability: Capability) -> bool:
    return capability in ROLE_CAPABILITIES[role]
