from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.audit import write_audit
from app.config import get_settings
from app.control import OperationInProgress, control
from app.database import get_db
from app.deps import client_ip, require_capability
from app.docker_ctl import recent_logs, restart_minecraft, start_minecraft, stop_minecraft
from app.minecraft import send_rcon_command
from app.models import User
from app.monitor import get_status
from app.rbac import Capability
from app.schemas import CommandRequest, CommandResponse, LogsResponse, ServerStatusResponse

router = APIRouter(prefix="/server", tags=["server"])
settings = get_settings()


@router.get("/status", response_model=ServerStatusResponse)
def server_status(_user: User = Depends(require_capability(Capability.VIEW_SERVER))) -> ServerStatusResponse:
    return get_status()


@router.post("/start", response_model=ServerStatusResponse)
async def server_start(
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_capability(Capability.CONTROL_SERVER)),
) -> ServerStatusResponse:
    await _run_operation("start", start_minecraft, db, user, request)
    return get_status()


@router.post("/stop", response_model=ServerStatusResponse)
async def server_stop(
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_capability(Capability.CONTROL_SERVER)),
) -> ServerStatusResponse:
    def _stop() -> None:
        stop_minecraft(timeout=settings.docker_stop_timeout)

    await _run_operation("stop", _stop, db, user, request)
    return get_status()


@router.post("/restart", response_model=ServerStatusResponse)
async def server_restart(
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_capability(Capability.CONTROL_SERVER)),
) -> ServerStatusResponse:
    def _restart() -> None:
        restart_minecraft(timeout=settings.docker_stop_timeout)

    await _run_operation("restart", _restart, db, user, request)
    return get_status()


@router.get("/logs", response_model=LogsResponse)
def server_logs(_user: User = Depends(require_capability(Capability.VIEW_LOGS))) -> LogsResponse:
    try:
        lines = recent_logs(settings.log_tail_lines)
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return LogsResponse(lines=lines)


@router.post("/command", response_model=CommandResponse)
def server_command(
    payload: CommandRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_capability(Capability.SEND_COMMAND)),
) -> CommandResponse:
    try:
        response_text = send_rcon_command(payload.command)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not send the RCON command",
        ) from exc

    write_audit(
        db,
        "COMMAND_SENT",
        user_id=user.id,
        ip_address=client_ip(request),
        metadata={"command": payload.command.strip()},
    )
    return CommandResponse(command=payload.command.strip(), response=response_text)


async def _run_operation(name: str, worker, db: Session, user: User, request: Request) -> None:
    try:
        await control.run(name, worker)
    except OperationInProgress as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to {name} the Minecraft server",
        ) from exc

    write_audit(
        db,
        f"SERVER_{name.upper()}",
        user_id=user.id,
        ip_address=client_ip(request),
        metadata={"container": settings.minecraft_container},
    )
