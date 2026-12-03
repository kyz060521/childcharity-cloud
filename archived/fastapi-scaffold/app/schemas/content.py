from __future__ import annotations

from datetime import datetime

from app.schemas.common import APIModel


class CategoryCreate(APIModel):
    name: str
    code: str
    sort: int = 0


class CategoryOut(APIModel):
    id: int
    name: str
    code: str
    sort: int
    status: str


class CourseCreate(APIModel):
    title: str
    summary: str = ""
    category_id: int | None = None
    grade: str | None = None
    cover_url: str | None = None
    video_url: str | None = None
    duration_sec: int = 0
    org_id: int | None = None


class CourseUpdate(APIModel):
    title: str | None = None
    summary: str | None = None
    category_id: int | None = None
    grade: str | None = None
    cover_url: str | None = None
    video_url: str | None = None
    duration_sec: int | None = None


class CourseOut(APIModel):
    id: int
    title: str
    summary: str = ""
    category_id: int | None = None
    category_name: str | None = None
    grade: str | None = None
    cover_url: str | None = None
    video_url: str | None = None
    duration_sec: int = 0
    status: str
    reject_reason: str | None = None
    view_count: int = 0
    like_count: int = 0
    favorite_count: int = 0
    lesson_count: int = 0
    org_id: int | None = None
    author_name: str | None = None
    published_at: datetime | None = None
    created_at: datetime


class LessonCreate(APIModel):
    title: str
    video_url: str | None = None
    duration_sec: int = 0
    sort: int = 0


class LessonOut(APIModel):
    id: int
    course_id: int
    title: str
    video_url: str | None = None
    duration_sec: int = 0
    sort: int


class ContentCreate(APIModel):
    content_type: str
    title: str
    summary: str = ""
    body: str = ""
    grade: str | None = None
    cover_url: str | None = None
    media_url: str | None = None
    org_id: int | None = None


class ContentUpdate(APIModel):
    title: str | None = None
    summary: str | None = None
    body: str | None = None
    grade: str | None = None
    cover_url: str | None = None
    media_url: str | None = None


class ContentOut(APIModel):
    id: int
    content_type: str
    title: str
    summary: str = ""
    body: str = ""
    grade: str | None = None
    cover_url: str | None = None
    media_url: str | None = None
    status: str
    reject_reason: str | None = None
    view_count: int = 0
    like_count: int = 0
    published_at: datetime | None = None
    created_at: datetime


class ReviewRequest(APIModel):
    """action=approve 通过；action=reject 驳回必须带 reason。"""

    action: str
    reason: str | None = None


class ViewEventCreate(APIModel):
    target_type: str
    target_id: int
    duration_sec: int = 0
