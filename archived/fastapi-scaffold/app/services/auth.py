"""认证：管理员账号密码登录、微信小程序 openid 登录、改密、当前用户视图。"""

from __future__ import annotations

from sqlmodel import Session, select

from app import biz_log, config
from app.errors import ApiError
from app.models import User, utcnow
from app.permissions import DEFAULT_ROLE, ROLE_NAMES
from app.schemas.auth import LoginRequest, SessionUser, TokenPair, WxLoginRequest
from app.security import hash_password, verify_password
from app.services import sessions, wechat
from app.services.users import grant_default_role


def _token_pair(db: Session, user: User, *, ip: str | None, ua: str | None) -> TokenPair:
    access, refresh, expires_in = sessions.issue_tokens(db, user, ip=ip, ua=ua)
    return TokenPair(
        access_token=access,
        refresh_token=refresh,
        expires_in=expires_in,
        user=session_user_view(db, user),
    )


def session_user_view(db: Session, user: User) -> SessionUser:
    roles = sessions.roles_of(db, user.id or 0)
    return SessionUser(
        id=user.id or 0,
        phone=user.phone,
        nickname=user.nickname,
        avatar_url=user.avatar_url,
        org_id=user.org_id,
        roles=roles,
        permissions=sessions.permissions_of_roles(roles),
        must_set_password=user.must_set_password,
    )


def login(db: Session, payload: LoginRequest, *, ip: str | None, ua: str | None) -> TokenPair:
    account = payload.account.strip()
    user = db.exec(select(User).where((User.phone == account) | (User.nickname == account))).first()
    if user is None or not user.password_hash:
        # 账号不存在也走一次校验，避免时序侧信道
        verify_password(None, payload.password)
        raise ApiError(401, "INVALID_CREDENTIALS", "账号或密码错误")
    if not verify_password(user.password_hash, payload.password):
        raise ApiError(401, "INVALID_CREDENTIALS", "账号或密码错误")
    if user.status != "active" or user.deleted_at is not None:
        raise ApiError(403, "ACCOUNT_DISABLED", "账号已被停用")
    biz_log.info("auth.login", user_id=user.id, method="password")
    return _token_pair(db, user, ip=ip, ua=ua)


def wx_login(db: Session, payload: WxLoginRequest, *, ip: str | None, ua: str | None) -> TokenPair:
    """微信小程序登录：code → openid，首次登录自动建号并授予默认角色（家长/监护人）。"""
    session_info = wechat.code2session(payload.code)
    openid = session_info["openid"]
    user = db.exec(select(User).where(User.openid == openid)).first()
    if user is None:
        user = User(
            openid=openid,
            unionid=session_info.get("unionid"),
            nickname=payload.nickname or "微信用户",
            avatar_url=payload.avatar_url,
            status="active",
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        grant_default_role(db, user, DEFAULT_ROLE)
        biz_log.info("auth.wx_register", user_id=user.id)
    if user.status != "active" or user.deleted_at is not None:
        raise ApiError(403, "ACCOUNT_DISABLED", "账号已被停用")
    biz_log.info("auth.login", user_id=user.id, method="wechat")
    return _token_pair(db, user, ip=ip, ua=ua)


def change_password(db: Session, user: User, old_password: str | None, new_password: str, confirm: str) -> None:
    if new_password != confirm:
        raise ApiError(422, "PASSWORD_MISMATCH", "两次输入的新密码不一致")
    if len(new_password) < 8:
        raise ApiError(422, "WEAK_PASSWORD", "新密码至少 8 位")
    if user.password_hash and not verify_password(user.password_hash, old_password or ""):
        raise ApiError(403, "INVALID_CREDENTIALS", "原密码错误")
    user.password_hash = hash_password(new_password)
    user.must_set_password = False
    user.updated_at = utcnow()
    db.add(user)
    db.commit()
    sessions.revoke_all(db, user.id or 0)
    biz_log.info("auth.change_password", user_id=user.id)


def logout(db: Session, refresh_token: str | None) -> None:
    if refresh_token:
        sessions.revoke(db, refresh_token)


def role_catalog() -> dict[str, str]:
    return dict(ROLE_NAMES)


__all__ = [
    "change_password",
    "config",
    "login",
    "logout",
    "role_catalog",
    "session_user_view",
    "wx_login",
]
