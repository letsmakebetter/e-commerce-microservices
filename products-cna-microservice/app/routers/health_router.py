"""Liveness and readiness, in the shape every service of the platform uses."""

from __future__ import annotations

import time

from fastapi import APIRouter, Response
from sqlalchemy import text

from app.db.config import engine
from app.db.startup import database_setup
from app.messaging.broker import get_broker
from app.search.client import ping as elastic_ping
from app.settings import settings

router = APIRouter(tags=["System"])

_STARTED_AT = time.monotonic()


async def _database_up() -> bool:
    try:
        async with engine.connect() as connection:
            await connection.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@router.get("/health")
async def health(response: Response) -> dict:
    database_ok = await _database_up()
    elastic_ok = await elastic_ping()
    # Elasticsearch only affects search, so the service is "degraded" without
    # it but still usable; without PostgreSQL it can serve nothing.
    dependencies = {
        "postgresql": "up" if database_ok else "down",
        "elasticsearch": "up" if elastic_ok else "down",
    }
    healthy = database_ok and elastic_ok

    # RabbitMQ, when used, is like Elasticsearch: without it the catalog still
    # works, but events are not sent and search is not kept up to date.
    broker = get_broker()
    if broker.enabled:
        dependencies["rabbitmq"] = "up" if broker.connected else "down"
        healthy = healthy and broker.connected

    response.status_code = 200 if healthy else 503

    return {
        "status": "ok" if healthy else "degraded",
        "service": settings.service_name,
        "version": settings.version,
        "uptimeSeconds": round(time.monotonic() - _STARTED_AT),
        "dependencies": dependencies,
    }


@router.get("/ready")
async def ready(response: Response) -> dict:
    # Not ready while start-up is still waiting to create the tables.
    ready = await _database_up() and not database_setup.pending
    response.status_code = 200 if ready else 503
    return {"ready": ready}
