"""审计日志：管理端写操作一律留痕（谁、做了什么、对哪个对象、从哪个 IP）。"""

from __future__ import annotations

from typing import Any

from sqlmodel import Session, func, select

from app.models import AuditLog, utcnow


def record(
    db: Session,
    *,
    action: str,
    actor_id: int | None,
    actor_name: str = "",
    target_type: str = "",
    target_id: int | None = None,
    ip: str | None = None,
    user_agent: str | None = None,
    detail: dict[str, Any] | None = None,
) -> None:
    db.add(
        AuditLog(
            actor_id=actor_id,
            actor_name=actor_name,
            action=action,
            target_type=target_type,
            target_id=target_id,
            ip=ip,
            user_agent=(user_agent or "")[:255] or None,
            detail=detail,
        )
    )
    db.commit()


def list_logs(
    db: Session, *, action: str | None, actor_id: int | None, page: int, page_size: int
) -> tuple[list[AuditLog], int]:
    stmt = select(AuditLog)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    if actor_id is not None:
        stmt = stmt.where(AuditLog.actor_id == actor_id)
    total = db.exec(select(func.count()).select_from(stmt.subquery())).one()
    rows = db.exec(stmt.order_by(AuditLog.id.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    return list(rows), int(total)


def retention_cutoff_days(days: int = 180) -> object:
    from datetime import timedelta

    return utcnow() - timedelta(days=days)
