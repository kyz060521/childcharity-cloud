from __future__ import annotations

from app.schemas.common import APIModel


class WxLoginRequest(APIModel):
    code: str
    # 可选：小程序 getPhoneNumber 拿到的加密数据，服务端解密后再绑定手机（未接微信加密时留空）
    phone_code: str | None = None
    nickname: str | None = None
    avatar_url: str | None = None


class LoginRequest(APIModel):
    """账号密码登录：phone 或 account（管理员用工号/手机号皆可）。"""

    account: str
    password: str


class RefreshRequest(APIModel):
    refresh_token: str


class ChangePasswordRequest(APIModel):
    old_password: str | None = None
    new_password: str
    confirm_password: str


class SessionUser(APIModel):
    id: int
    phone: str | None = None
    nickname: str = ""
    avatar_url: str | None = None
    org_id: int | None = None
    roles: list[str] = []
    permissions: list[str] = []
    must_set_password: bool = False


class TokenPair(APIModel):
    access_token: str
    refresh_token: str
    expires_in: int
    user: SessionUser
