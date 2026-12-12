"""Activity logging helper service."""

from typing import Any
from sqlalchemy.orm import Session
from app.models.entities import ActivityLog


def log_activity(
    db: Session,
    *,
    user_id: str,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    project_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> ActivityLog:
    entry = ActivityLog(
        user_id=user_id,
        project_id=project_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        details_json=details,
    )
    db.add(entry)
    return entry
