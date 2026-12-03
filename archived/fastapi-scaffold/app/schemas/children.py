from __future__ import annotations

from datetime import date, datetime

from app.schemas.common import APIModel


class ChildCreate(APIModel):
    name: str
    gender: str = "unknown"
    birth_date: date | None = None
    grade: str | None = None
    avatar_url: str | None = None
    note: str | None = None
    org_id: int | None = None
    # 监护人手机号：不存在则按手机号自动建号（公益场景常见：志愿者代建档）
    guardian_phone: str | None = None


class ChildUpdate(APIModel):
    name: str | None = None
    gender: str | None = None
    birth_date: date | None = None
    grade: str | None = None
    avatar_url: str | None = None
    note: str | None = None
    status: str | None = None


class ChildOut(APIModel):
    id: int
    name: str
    gender: str
    birth_date: date | None = None
    grade: str | None = None
    avatar_url: str | None = None
    org_id: int | None = None
    status: str
    # note 只对被授权人返回，见 services/children.py 的 to_out
    note: str | None = None
    guardians: list["GuardianOut"] = []
    created_at: datetime


class GuardianOut(APIModel):
    user_id: int
    nickname: str = ""
    phone: str | None = None
    relation: str
    is_primary: bool = False


ChildOut.model_rebuild()
