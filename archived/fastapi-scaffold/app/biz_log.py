"""请求/业务日志：结构化 JSON 行，便于 CloudWatch / Loki 采集（与 CRM app/biz_log.py 同规范）。"""

from __future__ import annotations

import json
import logging
import sys

_logger = logging.getLogger("biz")
if not _logger.handlers:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(message)s"))
    _logger.addHandler(handler)
    _logger.setLevel(logging.INFO)
    _logger.propagate = False


def info(event: str, **fields: object) -> None:
    _logger.info(json.dumps({"event": event, **fields}, ensure_ascii=False, default=str))
