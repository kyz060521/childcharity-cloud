"""环境配置：一律来自环境变量，代码里不写任何明文密钥（与 CRM server 同规范）。"""

from __future__ import annotations

import os


def _env(name: str, default: str | None = None, *, required: bool = False) -> str:
    value = (os.getenv(name) or "").strip()
    if value:
        return value
    if default is not None:
        return default
    if required:
        raise RuntimeError(f"{name} is required（写入 .env，见 .env.example）")
    return ""


def database_url() -> str:
    return _env("DATABASE_URL", "sqlite:///./var/childcharity.db")


def app_env() -> str:
    return _env("APP_ENV", "development").lower()


def is_production() -> bool:
    return app_env() in {"production", "prod"}


def jwt_secret() -> str:
    secret = _env("JWT_SECRET")
    if not secret:
        if is_production():
            raise RuntimeError("JWT_SECRET is required in production")
        # 开发环境才允许缺省，且每次启动随机，避免"弱密钥被沿用"
        import secrets

        return secrets.token_urlsafe(32)
    return secret


def jwt_algorithm() -> str:
    return _env("JWT_ALGORITHM", "HS256")


def access_token_minutes() -> int:
    return int(_env("ACCESS_TOKEN_MINUTES", "30"))


def refresh_token_days() -> int:
    return int(_env("REFRESH_TOKEN_DAYS", "14"))


def bootstrap_admin_phone() -> str:
    return _env("BOOTSTRAP_ADMIN_PHONE", "13800000000")


def bootstrap_admin_password() -> str:
    """引导超管口令：仅来自环境变量，生产缺失直接拒绝启动。"""
    value = _env("BOOTSTRAP_ADMIN_PASSWORD")
    if not value:
        if is_production():
            raise RuntimeError("BOOTSTRAP_ADMIN_PASSWORD is required in production")
        value = "ChangeMe@2026"
    return value


def wechat_appid() -> str:
    return _env("WECHAT_APPID")


def wechat_secret() -> str:
    return _env("WECHAT_SECRET")


def wechat_mock() -> bool:
    """开发环境用假 code 直接换 openid，便于本地联调；生产必须关闭。"""
    return _env("WECHAT_MOCK", "true" if not is_production() else "false").lower() in {"1", "true", "yes"}


def media_root() -> str:
    return _env("MEDIA_ROOT", "./var/media")


def media_base_url() -> str:
    return _env("MEDIA_BASE_URL", "http://127.0.0.1:8000/media")


def max_upload_mb() -> int:
    return int(_env("MAX_UPLOAD_MB", "10"))


def cors_origins() -> list[str]:
    raw = _env("CORS_ORIGINS", "")
    return [item.strip() for item in raw.split(",") if item.strip()]
