"""会话与令牌：refresh token 落库（存哈希）、可撤销、可轮换；角色从 user_roles 实时读。"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta

from sqlmodel import Session, select

from app import config
from app.errors import ApiError
from app.models import RefreshToken, Role, User, UserRole, utcnow
from app.permissions import ROLE_PERMISSIONS, permissions_of
from app.security import hash_token, new_token


@dataclass
class SessionContext:
    user: User
    roles: list[str]
    permissions: list[str]


def roles_of(db: Session, user_id: int) -> list[str]:
    role_ids = db.exec(select(UserRole.role_id).where(UserRole.user_id == user_id)).all()
    if not role_ids:
        return []
    return list(db.exec(select(Role.code).where(Role.id.in_(role_ids))).all())


def permissions_of_roles(roles: list[str]) -> list[str]:
    return sorted(p.value for p in permissions_of(roles))


def _issue_refresh(db: Session, user_id: int, ip: str | None, ua: str | None) -> str:
    token = new_token()
    db.add(
        RefreshToken(
            user_id=user_id,
            token_hash=hash_token(token),
            expires_at=utcnow() + timedelta(days=config.refresh_token_days()),
            ip=ip,
            user_agent=(ua or "")[:255] or None,
        )
    )
    db.commit()
    return token


def issue_tokens(
    db: Session, user: User, *, ip: str | None = None, ua: str | None = None
) -> tuple[str, str, int]:
    """返回 (access_token, refresh_token, expires_in)。"""
    from app.security import create_access_token

    roles = roles_of(db, user.id or 0)
    access, expires_in = create_access_token(user_id=user.id or 0, roles=roles)
    refresh = _issue_refresh(db, user.id or 0, ip, ua)
    user.last_login_at = utcnow()
    db.add(user)
    db.commit()
    return access, refresh, expires_in


def authenticate(db: Session, access_token: str | None) -> SessionContext:
    """Bearer access token → SessionContext；不查会话表，纯 JWT 校验。"""
    from app.security import decode_token

    if not access_token:
        raise ApiError(401, "UNAUTHENTICATED", "未登录")
    payload = decode_token(access_token)
    user_id = int(payload["sub"])
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None:
        raise ApiError(401, "UNAUTHENTICATED", "账号不存在")
    if user.status != "active":
        raise ApiError(403, "ACCOUNT_DISABLED", "账号已被停用")
    roles = roles_of(db, user_id)
    return SessionContext(user=user, roles=roles, permissions=permissions_of_roles(roles))


def rotate(db: Session, refresh_token: str, *, ip: str | None = None, ua: str | None = None) -> tuple[str, str, int]:
    """轮换：旧 refresh 立即作废，换新的一对令牌（防重放）。"""
    record = db.exec(select(RefreshToken).where(RefreshToken.token_hash == hash_token(refresh_token))).first()
    if record is None or record.revoked_at is not None:
        raise ApiError(401, "TOKEN_INVALID", "登录凭证无效")
    if record.expires_at < utcnow():
        raise ApiError(401, "TOKEN_EXPIRED", "登录已过期，请重新登录")
    user = db.get(User, record.user_id)
    if user is None or user.status != "active" or user.deleted_at is not None:
        raise ApiError(401, "UNAUTHENTICATED", "账号不可用")
    record.revoked_at = utcnow()
    db.add(record)
    db.commit()
    return issue_tokens(db, user, ip=ip, ua=ua)


def revoke(db: Session, refresh_token: str) -> None:
    record = db.exec(select(RefreshToken).where(RefreshToken.token_hash == hash_token(refresh_token))).first()
    if record is not None and record.revoked_at is None:
        record.revoked_at = utcnow()
        db.add(record)
        db.commit()


def revoke_all(db: Session, user_id: int) -> None:
    records = db.exec(select(RefreshToken).where(RefreshToken.user_id == user_id, RefreshToken.revoked_at == None)).all()  # noqa: E711
    for record in records:
        record.revoked_at = utcnow()
        db.add(record)
    db.commit()


def role_permissions(code: str) -> list[str]:
    return sorted(p.value for p in ROLE_PERMISSIONS.get(code, frozenset()))
