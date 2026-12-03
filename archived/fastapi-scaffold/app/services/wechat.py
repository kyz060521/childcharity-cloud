"""微信小程序 code2session。WECHAT_MOCK=true 时用假 openid，生产必须关闭（config 已兜底）。"""

from __future__ import annotations

import hashlib

import httpx

from app import config
from app.errors import ApiError

_CODE2SESSION = "https://api.weixin.qq.com/sns/jscode2session"


def code2session(code: str) -> dict[str, str]:
    if not code or len(code) < 4:
        raise ApiError(422, "INVALID_WX_CODE", "微信 code 不合法")
    if config.wechat_mock():
        # 开发/联调用：同一个 code 稳定映射到同一个 openid，便于多设备复现
        digest = hashlib.sha256(code.encode()).hexdigest()[:24]
        return {"openid": f"mock_{digest}", "session_key": "mock"}
    appid, secret = config.wechat_appid(), config.wechat_secret()
    if not appid or not secret:
        raise ApiError(500, "WECHAT_NOT_CONFIGURED", "微信登录未配置")
    try:
        resp = httpx.get(
            _CODE2SESSION,
            params={"appid": appid, "secret": secret, "js_code": code, "grant_type": "authorization_code"},
            timeout=5.0,
        )
        data = resp.json()
    except httpx.HTTPError:
        raise ApiError(502, "WECHAT_UNAVAILABLE", "微信登录服务暂不可用") from None
    if data.get("errcode"):
        raise ApiError(400, "WX_LOGIN_FAILED", f"微信登录失败: {data.get('errmsg')}")
    openid = data.get("openid")
    if not openid:
        raise ApiError(400, "WX_LOGIN_FAILED", "微信未返回 openid")
    return {"openid": openid, "unionid": data.get("unionid") or "", "session_key": data.get("session_key") or ""}
