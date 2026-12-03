"""RBAC：角色 → 权限点映射（DEC-RBAC-001）。角色存库，权限点集中在代码里，便于审计与代码评审。"""

from __future__ import annotations

from enum import StrEnum


class Permission(StrEnum):
    USER_READ = "user.read"
    USER_MANAGE = "user.manage"
    ORG_MANAGE = "org.manage"
    CHILD_READ = "child.read"
    CHILD_MANAGE = "child.manage"
    CONTENT_READ = "content.read"
    CONTENT_WRITE = "content.write"
    CONTENT_REVIEW = "content.review"
    COMMENT_MODERATE = "comment.moderate"
    MEDIA_UPLOAD = "media.upload"
    STATS_READ = "stats.read"
    AUDIT_READ = "audit.read"
    ROLE_MANAGE = "role.manage"


class RoleCode(StrEnum):
    SUPERADMIN = "superadmin"
    ORG_ADMIN = "org_admin"
    EDITOR = "editor"
    REVIEWER = "reviewer"
    TEACHER = "teacher"
    VOLUNTEER = "volunteer"
    GUARDIAN = "guardian"


ALL_PERMISSIONS: frozenset[Permission] = frozenset(Permission)

ROLE_PERMISSIONS: dict[str, frozenset[Permission]] = {
    RoleCode.SUPERADMIN: ALL_PERMISSIONS,
    RoleCode.ORG_ADMIN: frozenset(
        {
            Permission.USER_READ,
            Permission.USER_MANAGE,
            Permission.CHILD_READ,
            Permission.CHILD_MANAGE,
            Permission.CONTENT_READ,
            Permission.CONTENT_WRITE,
            Permission.CONTENT_REVIEW,
            Permission.COMMENT_MODERATE,
            Permission.MEDIA_UPLOAD,
            Permission.STATS_READ,
            Permission.AUDIT_READ,
        }
    ),
    RoleCode.EDITOR: frozenset(
        {
            Permission.CONTENT_READ,
            Permission.CONTENT_WRITE,
            Permission.MEDIA_UPLOAD,
            Permission.CHILD_READ,
        }
    ),
    RoleCode.REVIEWER: frozenset(
        {Permission.CONTENT_READ, Permission.CONTENT_REVIEW, Permission.COMMENT_MODERATE}
    ),
    RoleCode.TEACHER: frozenset(
        {Permission.CHILD_READ, Permission.CHILD_MANAGE, Permission.CONTENT_READ, Permission.MEDIA_UPLOAD}
    ),
    RoleCode.VOLUNTEER: frozenset({Permission.CHILD_READ, Permission.CONTENT_READ, Permission.MEDIA_UPLOAD}),
    RoleCode.GUARDIAN: frozenset({Permission.CHILD_READ, Permission.CONTENT_READ}),
}

# 新建用户默认角色：小程序微信登录用户即家长/监护人
DEFAULT_ROLE = RoleCode.GUARDIAN

ROLE_NAMES: dict[str, str] = {
    RoleCode.SUPERADMIN: "超级管理员",
    RoleCode.ORG_ADMIN: "机构管理员",
    RoleCode.EDITOR: "内容编辑",
    RoleCode.REVIEWER: "内容审核",
    RoleCode.TEACHER: "教师",
    RoleCode.VOLUNTEER: "志愿者",
    RoleCode.GUARDIAN: "家长/监护人",
}


def permissions_of(role_codes: list[str]) -> frozenset[Permission]:
    result: set[Permission] = set()
    for code in role_codes:
        result |= ROLE_PERMISSIONS.get(code, frozenset())
    return frozenset(result)


def has_permission(role_codes: list[str], permission: Permission) -> bool:
    return permission in permissions_of(role_codes)
