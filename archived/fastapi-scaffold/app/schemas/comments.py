from __future__ import annotations

from datetime import datetime

from app.schemas.common import APIModel


class CommentCreate(APIModel):
    target_type: str  # course / content
    target_id: int
    content: str
    parent_id: int | None = None
    reply_to_user_id: int | None = None


class CommentOut(APIModel):
    id: int
    target_type: str
    target_id: int
    user_id: int
    nickname: str = ""
    avatar_url: str | None = None
    content: str
    status: str
    like_count: int = 0
    reply_to_nickname: str | None = None
    created_at: datetime
    replies: list["CommentOut"] = []


CommentOut.model_rebuild()


class CommentReview(APIModel):
    action: str
    reason: str | None = None
