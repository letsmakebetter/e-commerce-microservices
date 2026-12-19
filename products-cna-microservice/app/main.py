"""Product Service - catalog, categories, inventory and search.

SFWE415 Group 4. Owner: Deniz Sismanyazici (2103060009).
"""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core import metrics
from app.core.errors import register_error_handlers
from app.core.log import setup_logging
from app.core.request_id import RequestIdMiddleware
from app.db.config import Base, engine
from app.discovery.consul import get_registry
from app.messaging import search_sync
from app.messaging.broker import get_broker
from app.routers import catalog_router, health_router, product_router, search_router
from app.settings import settings

# The tests keep pytest's own log capture, so JSON output is for real runs only.
if not os.getenv("TESTING"):
    setup_logging(settings.log_level)

log = logging.getLogger("product-service")


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)

    if settings.seed_on_start:
        from app.data.seed import seed

        result = await seed()
        log.info(
            "seeded the demo catalog",
            extra={"fields": {"products": result["products"], "deals": result["deals"]}},
        )

    # Both connect in the background, so start-up never waits for them.
    broker = get_broker()
    if settings.search_sync:
        broker.listen(search_sync.QUEUE, search_sync.ROUTING_KEYS, search_sync.handle)
    await broker.start()

    registry = get_registry()
    await registry.start()

    yield

    # Leave Consul first, so no new traffic arrives while shutting down.
    await registry.stop()
    await broker.close()

    from app.search.client import close as close_search

    await close_search()
    await engine.dispose()


app = FastAPI(
    title="Product Service",
    version=settings.version,
    description=(
        "Product catalog, categories, inventory and search for the e-commerce "
        "platform. PostgreSQL holds the catalog; Elasticsearch backs the search "
        "endpoints."
    ),
    lifespan=lifespan,
)

app.add_middleware(RequestIdMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_error_handlers(app)

app.include_router(health_router.router)
app.include_router(metrics.router)
app.include_router(product_router.router)
app.include_router(catalog_router.router)
app.include_router(search_router.router)
app.include_router(search_router.index_router)


if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
