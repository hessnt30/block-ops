import json

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_capability
from app.models import AuditLog, User
from app.rbac import Capability
from app.schemas import AuditEntry

router = APIRouter(prefix="/audit", tags=["audit"])


@router.get("", response_model=list[AuditEntry])
def list_audit(
    db: Session = Depends(get_db),
    _user: User = Depends(require_capability(Capability.VIEW_AUDIT)),
    limit: int = Query(default=100, ge=1, le=200),
) -> list[AuditEntry]:
    rows = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)).all()
    user_ids = {row.user_id for row in rows if row.user_id is not None}
    usernames: dict[int, str] = {}
    if user_ids:
        users = db.scalars(select(User).where(User.id.in_(user_ids))).all()
        usernames = {user.id: user.username for user in users}

    entries: list[AuditEntry] = []
    for row in rows:
        metadata = None
        if row.metadata_json:
            try:
                metadata = json.loads(row.metadata_json)
            except json.JSONDecodeError:
                metadata = {"raw": row.metadata_json}
        created = row.created_at
        entries.append(
            AuditEntry(
                id=row.id,
                user_id=row.user_id,
                username=usernames.get(row.user_id) if row.user_id else None,
                action=row.action,
                created_at=created.isoformat(),
                ip_address=row.ip_address,
                metadata=metadata,
            )
        )
    return entries
