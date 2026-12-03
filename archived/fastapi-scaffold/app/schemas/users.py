from __future__ import annotations

from datetime import datetime

from app.schemas.common import APIModel


class UserOut(APIModel):
    id: int
    phone: str | None = None
    nickname: str = ""
    avatar_url: str | None = None
    org_id: int | None = None
    status: str
    roles: list[str] = []
    last_login_at: datetime | None = None
    created_at: datetime


class UserCreate(APIModel):
    phone: str
    nickname: str = ""
    password: str | None = None
    org_id: int | None = None
    roles: list[str] = []


class UserUpdate(APIModel):
    nickname: str | None = None
    avatar_url: str | None = None
    org_id: int | None = None
    status: str | None = None


class ProfileUpdate(APIModel):
    nickname: str | None = None
    avatar_url: str | None = None


class RoleAssign(APIModel):
    roles: list[str]


class RoleOut(APIModel):
    id: int
    code: str
    name: str
    description: str
    permissions: list[str] = []


class OrganizationCreate(APIModel):
    name: str
    code: str
    org_type: str = "NGO"
    contact_name: str | None = None
    contact_phone: str | None = None


class OrganizationOut(APIModel):
    id: int
    name: str
    code: str
    org_type: str
    contact_name: str | None = None
    contact_phone: str | None = None
    status: str
    created_at: datetime
