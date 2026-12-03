"""用户与角色：建号、改资料、角色分配、分页查询。"""

from __future__ import annotations

from sqlmodel import Session, func, select

from app import biz_log
from app.errors import ApiError
from app.models import Role, User, UserRole, utcnow
from app.permissions import ROLE_NAMES, RoleCode, permissions_of
from app.schemas.users import UserCreate, UserOut, UserUpdate
from app.security import hash_password
from app.services import sessions


def ensure_role(db: Session, code: str) -> Role:
    role = db.exec(select(Role).where(Role.code == code)).first()
    if role is not None:
        return role
    role = Role(code=code, name=ROLE_NAMES.get(code, code), description=ROLE_NAMES.get(code, code))
    db.add(role)
    db.commit()
    db.refresh(role)
    return role


def grant_role(db: Session, user: User, code: str) -> None:
    role = ensure_role(db, code)
    exists = db.exec(select(UserRole).where(UserRole.user_id == user.id, UserRole.role_id == role.id)).first()
    if exists is None:
        db.add(UserRole(user_id=user.id or 0, role_id=role.id or 0))
        db.commit()


def grant_default_role(db: Session, user: User, code: str = RoleCode.GUARDIAN) -> None:
    grant_role(db, user, code)


def set_roles(db: Session, user: User, codes: list[str]) -> None:
    valid = set(ROLE_NAMES.keys())
    unknown = [c for c in codes if c not in valid]
    if unknown:
        raise ApiError(422, "UNKNOWN_ROLE", f"未知角色: {', '.join(unknown)}", {"unknown": unknown})
    current = db.exec(select(UserRole).where(UserRole.user_id == user.id)).all()
    for link in current:
        db.delete(link)
    db.commit()
    for code in codes:
        grant_role(db, user, code)
    biz_log.info("user.set_roles", user_id=user.id, roles=codes)


def roles_out(role_codes: list[str]) -> list[str]:
    return role_codes


def to_out(db: Session, user: User) -> UserOut:
    return UserOut(
        id=user.id or 0,
        phone=user.phone,
        nickname=user.nickname,
        avatar_url=user.avatar_url,
        org_id=user.org_id,
        status=user.status,
        roles=sessions.roles_of(db, user.id or 0),
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


def create_user(db: Session, payload: UserCreate) -> User:
    if db.exec(select(User).where(User.phone == payload.phone)).first() is not None:
        raise ApiError(409, "PHONE_EXISTS", "手机号已存在")
    user = User(
        phone=payload.phone,
        nickname=payload.nickname or payload.phone,
        org_id=payload.org_id,
        status="active",
        password_hash=hash_password(payload.password) if payload.password else None,
        must_set_password=payload.password is None,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    for code in payload.roles or [RoleCode.GUARDIAN]:
        grant_role(db, user, code)
    biz_log.info("user.created", user_id=user.id, roles=payload.roles)
    return user


def update_user(db: Session, user: User, payload: UserUpdate) -> User:
    data = payload.model_dump(exclude_unset=True)
    if "status" in data and data["status"] not in {"active", "disabled"}:
        raise ApiError(422, "INVALID_STATUS", "status 只能是 active/disabled")
    for key, value in data.items():
        setattr(user, key, value)
    user.updated_at = utcnow()
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def soft_delete(db: Session, user: User) -> None:
    user.deleted_at = utcnow()
    user.status = "disabled"
    db.add(user)
    db.commit()
    sessions.revoke_all(db, user.id or 0)
    biz_log.info("user.deleted", user_id=user.id)


def list_users(
    db: Session,
    *,
    keyword: str | None,
    org_id: int | None,
    status: str | None,
    page: int,
    page_size: int,
) -> tuple[list[User], int]:
    stmt = select(User).where(User.deleted_at == None)  # noqa: E711
    if keyword:
        stmt = stmt.where((User.phone.contains(keyword)) | (User.nickname.contains(keyword)))
    if org_id is not None:
        stmt = stmt.where(User.org_id == org_id)
    if status:
        stmt = stmt.where(User.status == status)
    total = db.exec(select(func.count()).select_from(stmt.subquery())).one()
    rows = db.exec(stmt.order_by(User.id.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    return list(rows), int(total)


__all__ = [
    "create_user",
    "ensure_role",
    "grant_default_role",
    "grant_role",
    "list_users",
    "permissions_of",
    "roles_out",
    "set_roles",
    "soft_delete",
    "to_out",
    "update_user",
]
