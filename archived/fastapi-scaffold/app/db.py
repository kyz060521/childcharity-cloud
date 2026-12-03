"""数据库引擎与会话依赖（pool 参数与 CRM server/app/db.py 保持一致）。"""

from __future__ import annotations

import os
from collections.abc import Generator
from functools import lru_cache
from typing import Annotated

from fastapi import Depends
from sqlalchemy import Engine
from sqlmodel import Session, create_engine

from app.config import database_url


def _int_env(name: str, default: int, minimum: int) -> int:
    raw = (os.getenv(name) or "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        raise RuntimeError(f"{name} must be an integer, got {raw!r}") from None
    if value < minimum:
        raise RuntimeError(f"{name} must be >= {minimum}, got {value}")
    return value


def _engine_kwargs(url: str) -> dict[str, object]:
    if url.startswith("sqlite"):
        # SQLite 仅供本地开发与测试；生产必须 PostgreSQL
        return {"connect_args": {"check_same_thread": False}}
    return {
        "pool_pre_ping": True,
        "pool_size": _int_env("DB_POOL_SIZE", 10, minimum=1),
        "max_overflow": _int_env("DB_MAX_OVERFLOW", 20, minimum=0),
        "pool_timeout": _int_env("DB_POOL_TIMEOUT", 10, minimum=1),
        "pool_recycle": _int_env("DB_POOL_RECYCLE", 1800, minimum=-1),
    }


@lru_cache
def get_engine() -> Engine:
    return create_engine(database_url(), **_engine_kwargs(database_url()))


def get_session() -> Generator[Session]:
    with Session(get_engine()) as session:
        yield session


# 接口返回并序列化后即关闭 Session、归还连接
SessionDep = Annotated[Session, Depends(get_session, scope="function")]
