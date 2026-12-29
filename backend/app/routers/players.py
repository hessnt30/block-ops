from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import require_capability
from app.models import MinecraftPlayer, PlayerSession, User
from app.monitor import get_status
from app.players import session_seconds
from app.rbac import Capability
from app.schemas import PlayerDetailResponse, PlayerSessionResponse, PlayerSummary

router = APIRouter(prefix="/players", tags=["players"])


def _aware(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _isoformat(value: datetime) -> str:
    return _aware(value).astimezone(timezone.utc).isoformat()


def _playtime_seconds(player: MinecraftPlayer, now: datetime) -> tuple[int, int, int | None, bool]:
    total = 0
    current = None
    online = False
    for item in player.sessions:
        end = _aware(item.left_at) if item.left_at else now
        start = _aware(item.joined_at)
        duration = max(0, int((end - start).total_seconds()))
        total += duration
        if item.left_at is None:
            online = True
            current = duration
    return total, len(player.sessions), current, online


@router.get("", response_model=list[PlayerSummary])
def list_players(
    db: Session = Depends(get_db),
    _user: User = Depends(require_capability(Capability.VIEW_PLAYERS)),
) -> list[PlayerSummary]:
    now = datetime.now(timezone.utc)
    online_ids = {player.id for player in get_status().players}
    players = db.scalars(
        select(MinecraftPlayer).options(selectinload(MinecraftPlayer.sessions)).order_by(
            MinecraftPlayer.current_username
        )
    ).all()
    summaries: list[PlayerSummary] = []
    for player in players:
        total, count, current, online = _playtime_seconds(player, now)
        summaries.append(
            PlayerSummary(
                id=player.id,
                uuid=player.uuid,
                current_username=player.current_username,
                first_seen_at=_isoformat(player.first_seen_at),
                last_seen_at=_isoformat(player.last_seen_at),
                total_playtime_seconds=total,
                session_count=count,
                online=player.id in online_ids or online,
                current_session_seconds=current if player.id in online_ids or online else None,
            )
        )
    summaries.sort(key=lambda item: (not item.online, item.current_username.lower()))
    return summaries


@router.get("/{player_id}", response_model=PlayerDetailResponse)
def player_detail(
    player_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(require_capability(Capability.VIEW_PLAYERS)),
) -> PlayerDetailResponse:
    player = db.scalar(
        select(MinecraftPlayer)
        .options(selectinload(MinecraftPlayer.sessions))
        .where(MinecraftPlayer.id == player_id)
    )
    if player is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Player not found")

    now = datetime.now(timezone.utc)
    total, count, current, online = _playtime_seconds(player, now)
    sessions = sorted(player.sessions, key=lambda item: item.joined_at, reverse=True)[:25]
    return PlayerDetailResponse(
        id=player.id,
        uuid=player.uuid,
        current_username=player.current_username,
        first_seen_at=_isoformat(player.first_seen_at),
        last_seen_at=_isoformat(player.last_seen_at),
        total_playtime_seconds=total,
        session_count=count,
        online=online,
        current_session_seconds=current if online else None,
        sessions=[
            PlayerSessionResponse(
                id=item.id,
                joined_at=_isoformat(item.joined_at),
                left_at=_isoformat(item.left_at) if item.left_at else None,
                end_reason=item.end_reason,
                duration_seconds=(
                    session_seconds(item.joined_at, _aware(item.left_at) if item.left_at else now)
                ),
            )
            for item in sessions
        ],
    )
