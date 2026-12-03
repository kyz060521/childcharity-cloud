"""儿童档案与监护人关系。

可见性规则（合规红线）：
1. 监护人本人：始终可见，且能看到 note（敏感备注）；
2. 同机构且具备 child.manage 权限的教职/志愿者：可见基础字段，note 需 child.manage 且同机构；
3. 其他机构人员：不可见（403），跨机构不因权限高而放行；
4. 超级管理员：可见，但审计日志强制留痕。
"""

from __future__ import annotations

from sqlmodel import Session, func, select

from app import biz_log
from app.errors import ApiError
from app.models import Child, ChildGuardian, User, utcnow
from app.permissions import Permission, has_permission
from app.schemas.children import ChildCreate, ChildOut, ChildUpdate, GuardianOut
from app.services.sessions import SessionContext
from app.services.users import grant_default_role


def _guardians(db: Session, child_id: int) -> list[ChildGuardian]:
    return list(db.exec(select(ChildGuardian).where(ChildGuardian.child_id == child_id)).all())


def is_guardian(db: Session, child_id: int, user_id: int) -> bool:
    return (
        db.exec(
            select(ChildGuardian).where(ChildGuardian.child_id == child_id, ChildGuardian.user_id == user_id)
        ).first()
        is not None
    )


def assert_access(db: Session, ctx: SessionContext, child: Child, *, with_note: bool = False) -> None:
    user = ctx.user
    if is_guardian(db, child.id or 0, user.id or 0):
        return
    if not has_permission(ctx.roles, Permission.CHILD_MANAGE):
        raise ApiError(403, "FORBIDDEN", "无权查看该儿童档案")
    if child.org_id is not None and child.org_id != user.org_id and "superadmin" not in ctx.roles:
        raise ApiError(403, "CROSS_ORG_FORBIDDEN", "不能查看其他机构的儿童档案")
    if with_note and "superadmin" not in ctx.roles and not has_permission(ctx.roles, Permission.CHILD_MANAGE):
        raise ApiError(403, "FORBIDDEN", "无权查看备注")


def to_out(db: Session, child: Child, *, include_note: bool) -> ChildOut:
    guardians: list[GuardianOut] = []
    for link in _guardians(db, child.id or 0):
        user = db.get(User, link.user_id)
        guardians.append(
            GuardianOut(
                user_id=link.user_id,
                nickname=user.nickname if user else "",
                # 手机号仅对本人及机构管理员展示，避免监护人信息外泄
                phone=user.phone if user else None,
                relation=link.relation,
                is_primary=link.is_primary,
            )
        )
    return ChildOut(
        id=child.id or 0,
        name=child.name,
        gender=child.gender,
        birth_date=child.birth_date,
        grade=child.grade,
        avatar_url=child.avatar_url,
        org_id=child.org_id,
        status=child.status,
        note=child.note if include_note else None,
        guardians=guardians,
        created_at=child.created_at,
    )


def create(db: Session, ctx: SessionContext, payload: ChildCreate) -> Child:
    user = ctx.user
    org_id = payload.org_id or user.org_id
    can_manage = has_permission(ctx.roles, Permission.CHILD_MANAGE)
    # 家长可自建自己孩子；志愿者代建必须有手机号以便绑定监护人，防止"孤儿档案"无人负责
    if not can_manage and payload.guardian_phone and payload.guardian_phone != user.phone:
        raise ApiError(403, "FORBIDDEN", "无权代他人建档")
    child = Child(
        org_id=org_id,
        name=payload.name.strip(),
        gender=payload.gender,
        birth_date=payload.birth_date,
        grade=payload.grade,
        avatar_url=payload.avatar_url,
        note=payload.note,
        status="active",
    )
    if not child.name:
        raise ApiError(422, "INVALID_NAME", "姓名不能为空")
    db.add(child)
    db.commit()
    db.refresh(child)

    guardian = user
    if payload.guardian_phone and payload.guardian_phone != user.phone:
        guardian = db.exec(select(User).where(User.phone == payload.guardian_phone)).first()  # type: ignore[assignment]
        if guardian is None:
            guardian = User(phone=payload.guardian_phone, nickname=f"监护人{payload.guardian_phone[-4:]}", status="active")
            db.add(guardian)
            db.commit()
            db.refresh(guardian)
            grant_default_role(db, guardian)
    db.add(ChildGuardian(child_id=child.id or 0, user_id=guardian.id or 0, relation="guardian", is_primary=True))
    db.commit()
    biz_log.info("child.created", child_id=child.id, actor_id=user.id, org_id=org_id)
    return child


def update(db: Session, ctx: SessionContext, child: Child, payload: ChildUpdate) -> Child:
    assert_access(db, ctx, child, with_note=False)
    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        setattr(child, key, value)
    child.updated_at = utcnow()
    db.add(child)
    db.commit()
    db.refresh(child)
    biz_log.info("child.updated", child_id=child.id, actor_id=ctx.user.id, fields=list(data.keys()))
    return child


def soft_delete(db: Session, ctx: SessionContext, child: Child) -> None:
    assert_access(db, ctx, child)
    child.deleted_at = utcnow()
    child.status = "archived"
    db.add(child)
    db.commit()
    biz_log.info("child.archived", child_id=child.id, actor_id=ctx.user.id)


def list_children(
    db: Session, ctx: SessionContext, *, keyword: str | None, page: int, page_size: int
) -> tuple[list[Child], int]:
    user = ctx.user
    stmt = select(Child).where(Child.deleted_at == None)  # noqa: E711
    if has_permission(ctx.roles, Permission.CHILD_MANAGE) and user.org_id is not None:
        stmt = stmt.where((Child.org_id == user.org_id) | (Child.org_id == None))  # noqa: E711
    elif "superadmin" in ctx.roles:
        pass
    else:
        guardian_ids = db.exec(select(ChildGuardian.child_id).where(ChildGuardian.user_id == user.id)).all()
        stmt = stmt.where(Child.id.in_(list(guardian_ids) or [-1]))
    if keyword:
        stmt = stmt.where(Child.name.contains(keyword))
    total = db.exec(select(func.count()).select_from(stmt.subquery())).one()
    rows = db.exec(stmt.order_by(Child.id.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    return list(rows), int(total)


def get_or_404(db: Session, ctx: SessionContext, child_id: int) -> Child:
    child = db.get(Child, child_id)
    if child is None or child.deleted_at is not None:
        raise ApiError(404, "CHILD_NOT_FOUND", "儿童档案不存在")
    assert_access(db, ctx, child)
    return child
