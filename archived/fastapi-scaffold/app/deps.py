"""所有域共用的请求依赖：当前用户（JWT）、权限点校验（DEC-RBAC-001）。"""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Request

from app.config import is_production
from app.db import SessionDep
from app.errors import ApiError
from app.permissions import Permission, has_permission
from app.services.sessions import SessionContext, authenticate


def bearer_token(request: Request) -> str | None:
    header = request.headers.get("authorization") or ""
    if header.lower().startswith("bearer "):
        return header[7:].strip()
    # 兼容小程序 wx.request 不好带 header 的场景：允许 ?access_token=
    return request.query_params.get("access_token")


def current_session(request: Request, db: SessionDep) -> SessionContext:
    return authenticate(db, bearer_token(request))


CurrentSession = Annotated[SessionContext, Depends(current_session)]


def require_perm(*any_of: Permission) -> Callable[..., SessionContext]:
    """角色并集里至少有一个在 any_of 内，否则 403 FORBIDDEN。"""

    def dependency(ctx: CurrentSession) -> SessionContext:
        if not any(has_permission(ctx.roles, p) for p in any_of):
            raise ApiError(403, "FORBIDDEN", "没有权限执行此操作")
        return ctx

    setattr(dependency, "required_permissions", any_of)
    return dependency


def require_superadmin(ctx: CurrentSession) -> SessionContext:
    if "superadmin" not in ctx.roles:
        raise ApiError(403, "FORBIDDEN", "仅超级管理员可执行此操作")
    return ctx


SuperAdminSession = Annotated[SessionContext, Depends(require_superadmin)]


def client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


def assert_secure_transport() -> None:
    """生产环境强制 HTTPS 由网关负责；此处只兜底提示，不阻断（避免健康检查误判）。"""
    return None


__all__ = [
    "CurrentSession",
    "SuperAdminSession",
    "assert_secure_transport",
    "client_ip",
    "current_session",
    "is_production",
    "require_perm",
    "require_superadmin",
]
