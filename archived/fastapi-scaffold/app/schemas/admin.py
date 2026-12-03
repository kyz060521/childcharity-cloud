from __future__ import annotations

from datetime import date, datetime
from typing import Any

from app.schemas.common import APIModel


class DayPoint(APIModel):
    day: date
    count: int


class StatsOut(APIModel):
    total_users: int
    total_children: int
    total_courses: int
    published_courses: int
    total_contents: int
    total_comments: int
    pending_reviews: int
    new_users_7d: int
    new_users_trend: list[DayPoint] = []
    top_courses: list[dict[str, Any]] = []


class AuditLogOut(APIModel):
    id: int
    actor_id: int | None = None
    actor_name: str
    action: str
    target_type: str
    target_id: int | None = None
    ip: str | None = None
    detail: dict[str, Any] | None = None
    created_at: datetime
