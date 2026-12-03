"""全部数据表（SQLModel）。字段命名、软删除、审计列与 CRM server/app/models.py 同规范。

未成年人数据合规要点：
- children 表不存身份证号、不存照片原图路径（只存对象存储 URL）；
- child 的可见性由 child_guardians 关系 + organization 归属共同决定，见 services/children.py；
- 所有用户可识别信息（phone/openid）加密存储不在本版本范围，已建 index 便于后续加列。
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import Column, UniqueConstraint
from sqlalchemy import JSON
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    """统一存 naive UTC：PostgreSQL/SQLite 都按无时区时间落库，比较不会踩 aware/naive 的坑。"""
    return datetime.now(UTC).replace(tzinfo=None)


class Organization(SQLModel, table=True):
    """公益机构 / 学校 / 合作单位：多租户维度。"""

    __tablename__ = "organizations"

    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(max_length=120, index=True)
    code: str = Field(max_length=64, unique=True, index=True)
    org_type: str = Field(default="NGO", max_length=32)  # NGO / SCHOOL / GOV / ENTERPRISE
    contact_name: str | None = Field(default=None, max_length=64)
    contact_phone: str | None = Field(default=None, max_length=32)
    status: str = Field(default="active", max_length=16, index=True)  # active / disabled
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class User(SQLModel, table=True):
    __tablename__ = "users"

    id: int | None = Field(default=None, primary_key=True)
    openid: str | None = Field(default=None, max_length=64, unique=True, index=True)
    unionid: str | None = Field(default=None, max_length=64, index=True)
    phone: str | None = Field(default=None, max_length=32, unique=True, index=True)
    nickname: str = Field(default="", max_length=64)
    avatar_url: str | None = Field(default=None, max_length=512)
    password_hash: str | None = Field(default=None)
    org_id: int | None = Field(default=None, foreign_key="organizations.id", index=True)
    status: str = Field(default="active", max_length=16, index=True)  # active / disabled
    must_set_password: bool = Field(default=False)
    last_login_at: datetime | None = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    deleted_at: datetime | None = Field(default=None)


class Role(SQLModel, table=True):
    __tablename__ = "roles"

    id: int | None = Field(default=None, primary_key=True)
    code: str = Field(max_length=32, unique=True, index=True)
    name: str = Field(max_length=64)
    description: str = Field(default="", max_length=255)
    is_system: bool = Field(default=True)
    created_at: datetime = Field(default_factory=utcnow)


class UserRole(SQLModel, table=True):
    __tablename__ = "user_roles"
    __table_args__ = (UniqueConstraint("user_id", "role_id", name="uq_user_role"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    role_id: int = Field(foreign_key="roles.id", index=True)
    created_at: datetime = Field(default_factory=utcnow)


class Child(SQLModel, table=True):
    """儿童档案：仅监护人与其所属机构授权人员可见（合规红线，见 services/children.py）。"""

    __tablename__ = "children"

    id: int | None = Field(default=None, primary_key=True)
    org_id: int | None = Field(default=None, foreign_key="organizations.id", index=True)
    name: str = Field(max_length=64)
    gender: str = Field(default="unknown", max_length=8)  # male / female / unknown
    birth_date: date | None = Field(default=None)
    grade: str | None = Field(default=None, max_length=16)
    avatar_url: str | None = Field(default=None, max_length=512)
    note: str | None = Field(default=None, max_length=1000)
    status: str = Field(default="active", max_length=16)
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    deleted_at: datetime | None = Field(default=None)


class ChildGuardian(SQLModel, table=True):
    __tablename__ = "child_guardians"
    __table_args__ = (UniqueConstraint("child_id", "user_id", name="uq_child_guardian"),)

    id: int | None = Field(default=None, primary_key=True)
    child_id: int = Field(foreign_key="children.id", index=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    relation: str = Field(default="guardian", max_length=16)  # parent / guardian / teacher
    is_primary: bool = Field(default=False)
    created_at: datetime = Field(default_factory=utcnow)


class Category(SQLModel, table=True):
    __tablename__ = "categories"

    id: int | None = Field(default=None, primary_key=True)
    name: str = Field(max_length=64)
    code: str = Field(max_length=32, unique=True, index=True)
    sort: int = Field(default=0)
    status: str = Field(default="active", max_length=16)
    created_at: datetime = Field(default_factory=utcnow)


class Course(SQLModel, table=True):
    """课程：draft → pending → published ↔ offline，审核不通过落 rejected 并记 reject_reason。"""

    __tablename__ = "courses"

    id: int | None = Field(default=None, primary_key=True)
    org_id: int | None = Field(default=None, foreign_key="organizations.id", index=True)
    category_id: int | None = Field(default=None, foreign_key="categories.id", index=True)
    author_id: int | None = Field(default=None, foreign_key="users.id", index=True)
    grade: str | None = Field(default=None, max_length=16, index=True)
    title: str = Field(max_length=120, index=True)
    summary: str = Field(default="", max_length=1000)
    cover_url: str | None = Field(default=None, max_length=512)
    video_url: str | None = Field(default=None, max_length=512)
    duration_sec: int = Field(default=0)
    status: str = Field(default="draft", max_length=16, index=True)
    reject_reason: str | None = Field(default=None, max_length=255)
    view_count: int = Field(default=0)
    like_count: int = Field(default=0)
    favorite_count: int = Field(default=0)
    published_at: datetime | None = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    deleted_at: datetime | None = Field(default=None)


class Lesson(SQLModel, table=True):
    __tablename__ = "lessons"

    id: int | None = Field(default=None, primary_key=True)
    course_id: int = Field(foreign_key="courses.id", index=True)
    title: str = Field(max_length=120)
    video_url: str | None = Field(default=None, max_length=512)
    duration_sec: int = Field(default=0)
    sort: int = Field(default=0)
    created_at: datetime = Field(default_factory=utcnow)


class Content(SQLModel, table=True):
    """轻内容：百科知识 / 英语启蒙 / 绘本阅读 / 哄睡故事（对应小程序四个入口页）。"""

    __tablename__ = "contents"

    id: int | None = Field(default=None, primary_key=True)
    org_id: int | None = Field(default=None, foreign_key="organizations.id", index=True)
    author_id: int | None = Field(default=None, foreign_key="users.id", index=True)
    content_type: str = Field(max_length=32, index=True)  # baike / english / readbook / sleep_story
    grade: str | None = Field(default=None, max_length=16, index=True)
    title: str = Field(max_length=120, index=True)
    summary: str = Field(default="", max_length=500)
    body: str = Field(default="")  # 富文本 / Markdown
    cover_url: str | None = Field(default=None, max_length=512)
    media_url: str | None = Field(default=None, max_length=512)
    status: str = Field(default="draft", max_length=16, index=True)
    reject_reason: str | None = Field(default=None, max_length=255)
    view_count: int = Field(default=0)
    like_count: int = Field(default=0)
    published_at: datetime | None = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    deleted_at: datetime | None = Field(default=None)


class Comment(SQLModel, table=True):
    __tablename__ = "comments"

    id: int | None = Field(default=None, primary_key=True)
    target_type: str = Field(max_length=16, index=True)  # course / content
    target_id: int = Field(index=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    parent_id: int | None = Field(default=None, foreign_key="comments.id", index=True)
    reply_to_user_id: int | None = Field(default=None, foreign_key="users.id")
    content: str = Field(max_length=1000)
    status: str = Field(default="pending", max_length=16, index=True)  # pending/approved/rejected
    reject_reason: str | None = Field(default=None, max_length=255)
    like_count: int = Field(default=0)
    created_at: datetime = Field(default_factory=utcnow)


class Favorite(SQLModel, table=True):
    __tablename__ = "favorites"
    __table_args__ = (UniqueConstraint("user_id", "target_type", "target_id", name="uq_favorite"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    target_type: str = Field(max_length=16)
    target_id: int
    created_at: datetime = Field(default_factory=utcnow)


class LearningProgress(SQLModel, table=True):
    __tablename__ = "learning_progress"
    __table_args__ = (UniqueConstraint("user_id", "lesson_id", name="uq_progress_lesson"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    child_id: int | None = Field(default=None, foreign_key="children.id", index=True)
    course_id: int = Field(foreign_key="courses.id", index=True)
    lesson_id: int | None = Field(default=None, foreign_key="lessons.id")
    position_sec: int = Field(default=0)
    completed: bool = Field(default=False)
    updated_at: datetime = Field(default_factory=utcnow)


class RefreshToken(SQLModel, table=True):
    __tablename__ = "refresh_tokens"

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    token_hash: str = Field(max_length=64, unique=True, index=True)
    expires_at: datetime
    revoked_at: datetime | None = Field(default=None)
    ip: str | None = Field(default=None, max_length=64)
    user_agent: str | None = Field(default=None, max_length=255)
    created_at: datetime = Field(default_factory=utcnow)


class AuditLog(SQLModel, table=True):
    __tablename__ = "audit_logs"

    id: int | None = Field(default=None, primary_key=True)
    actor_id: int | None = Field(default=None, index=True)
    actor_name: str = Field(default="", max_length=64)
    action: str = Field(max_length=64, index=True)
    target_type: str = Field(default="", max_length=32)
    target_id: int | None = Field(default=None)
    ip: str | None = Field(default=None, max_length=64)
    user_agent: str | None = Field(default=None, max_length=255)
    detail: dict[str, Any] | None = Field(default=None, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow, index=True)


class ViewEvent(SQLModel, table=True):
    """播放/阅读埋点：统计与推荐的数据底座，异步写、不阻塞主链路。"""

    __tablename__ = "view_events"

    id: int | None = Field(default=None, primary_key=True)
    user_id: int | None = Field(default=None, foreign_key="users.id", index=True)
    target_type: str = Field(max_length=16, index=True)
    target_id: int = Field(index=True)
    duration_sec: int = Field(default=0)
    created_at: datetime = Field(default_factory=utcnow, index=True)
