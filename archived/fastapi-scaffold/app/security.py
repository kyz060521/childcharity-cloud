"""登录安全原语：argon2id 口令散列、JWT 签发/校验、随机令牌（与 CRM DEC-009 同规范）。"""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app import config

_hasher = PasswordHasher()
# 账号不存在时也跑一次校验，让"没有这个账号"与"密码错"在耗时上不可区分
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_access_token(*, user_id: int, roles: list[str]) -> tuple[str, int]:
    """返回 (token, 过期秒数)。"""
    minutes = config.access_token_minutes()
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "roles": roles,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=minutes)).timestamp()),
    }
    token = jwt.encode(payload, config.jwt_secret(), algorithm=config.jwt_algorithm())
    return token, minutes * 60


def decode_token(token: str, *, expected_type: str = "access") -> dict[str, Any]:
    try:
        payload = jwt.decode(token, config.jwt_secret(), algorithms=[config.jwt_algorithm()])
    except jwt.ExpiredSignatureError:
        from app.errors import ApiError

        raise ApiError(401, "TOKEN_EXPIRED", "登录已过期，请重新登录") from None
    except jwt.PyJWTError:
        from app.errors import ApiError

        raise ApiError(401, "TOKEN_INVALID", "登录凭证无效") from None
    if payload.get("type") != expected_type:
        from app.errors import ApiError

        raise ApiError(401, "TOKEN_INVALID", "登录凭证无效")
    return payload
