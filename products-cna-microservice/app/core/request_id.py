"""Give every request an id and echo it back, so one request can be followed
across the gateway and the services.

The same middleware writes one log line per request (see app/core/log.py), with
the request id in it. In Grafana, searching for that id shows the request in
the gateway and in every service it reached.
"""

from __future__ import annotations

import logging
import time
import uuid
from contextvars import ContextVar

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.core import metrics

access_log = logging.getLogger("product-service.access")

# The id of the request being handled, readable from anywhere below the router.
# Events carry it, so one request can be followed through RabbitMQ as well.
current_request_id: ContextVar[str | None] = ContextVar("current_request_id", default=None)

# Docker and the gateway call these every few seconds. They are logged at
# DEBUG so they do not hide the real traffic at the default INFO level.
QUIET_PATHS = {"/health", "/ready", "/metrics"}


def _level_for(path: str, status: int) -> int:
    if status >= 500:
        return logging.ERROR
    if path in QUIET_PATHS:
        return logging.DEBUG
    return logging.INFO


class RequestIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
        request.state.request_id = request_id
        token = current_request_id.set(request_id)

        start = time.perf_counter()
        # Stays 500 if the app raises: the error handler answers with a 500.
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
        finally:
            seconds = time.perf_counter() - start
            metrics.observe_request(request, status, seconds)
            path = request.url.path
            fields = {
                "requestId": request_id,
                "method": request.method,
                "path": path + (f"?{request.url.query}" if request.url.query else ""),
                "status": status,
                "durationMs": round(seconds * 1000),
            }
            user_id = request.headers.get("x-user-id")
            if user_id:
                fields["userId"] = user_id
            access_log.log(_level_for(path, status), "request", extra={"fields": fields})
            current_request_id.reset(token)

        response.headers["X-Request-Id"] = request_id
        return response
