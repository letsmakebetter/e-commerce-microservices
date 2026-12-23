"""JSON logs on stdout, one line per event.

Every container of the platform writes its logs to stdout. Grafana Alloy reads
them from Docker and sends them to Loki, and Grafana shows them in one place.
The line format is the team contract in docs/api-contracts/log-format.md.
"""

from __future__ import annotations

import json
import logging
import sys
from datetime import datetime, timezone

from app.settings import settings


class JsonFormatter(logging.Formatter):
    """Turns a log record into one JSON line.

    Extra fields are passed as ``extra={"fields": {...}}`` and are added at the
    top level of the line, so Loki can filter on them with ``| json``.
    """

    def format(self, record: logging.LogRecord) -> str:
        entry: dict = {
            "time": datetime.fromtimestamp(record.created, timezone.utc)
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z"),
            "level": record.levelname.lower(),
            "service": settings.service_name,
            "logger": record.name,
            "message": record.getMessage(),
        }
        fields = getattr(record, "fields", None)
        if isinstance(fields, dict):
            entry.update(fields)
        if record.exc_info:
            entry["error"] = self.formatException(record.exc_info)
        return json.dumps(entry, default=str)


def setup_logging(level: str = "INFO") -> None:
    """Send every log record, including uvicorn's own, to stdout as JSON."""
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())

    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level.upper())

    # uvicorn sets up its own text handlers before it imports the app. Hand its
    # messages to the root logger so they come out as JSON too.
    for name in ("uvicorn", "uvicorn.error"):
        uvicorn_logger = logging.getLogger(name)
        uvicorn_logger.handlers = []
        uvicorn_logger.propagate = True

    # The request log in app/core/request_id.py replaces uvicorn's access log,
    # because it also carries the request id and the duration.
    logging.getLogger("uvicorn.access").disabled = True

    # While RabbitMQ is still starting, aiormq logs every failed attempt as an
    # error. app/messaging/broker.py already logs one warning per attempt, so
    # these would only fill the Grafana error panel during a normal start-up.
    logging.getLogger("aiormq.connection").setLevel(logging.CRITICAL)
