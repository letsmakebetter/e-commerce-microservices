"""Keeps Elasticsearch in step with the catalog by listening to product events.

Before the broker, the index was only rebuilt by POST /api/v1/index/reindex.
Now every product change reaches the index a moment after it is committed.

The listener does not trust the event's contents: it reads the product again
from PostgreSQL (the source of truth) and copies that. So it is safe to run
the same event twice, or to get two events in the wrong order.
"""

from __future__ import annotations

import logging

from app.core import metrics
from app.db.config import async_session
from app.messaging.events import ALL_PRODUCT_EVENTS
from app.repositories.product_repository import ProductRepository
from app.search.indexer import ensure_index, index_product, remove_product

log = logging.getLogger("product-service.search-sync")

QUEUE = "product-service.search-index"
ROUTING_KEYS = ALL_PRODUCT_EVENTS


async def handle(event: dict) -> None:
    product_id = event["productId"]

    try:
        async with async_session() as session:
            product = await ProductRepository(session).get(product_id)
            await ensure_index()
            if product is None:
                # Deleted, possibly after this event was sent.
                await remove_product(product_id)
                action = "removed"
            else:
                await index_product(product)
                action = "indexed"
    except Exception:
        metrics.SEARCH_SYNC.labels("failed").inc()
        raise
    metrics.SEARCH_SYNC.labels(action).inc()

    log.info(
        "search index updated",
        extra={"fields": {"productId": product_id, "action": action, "eventType": event["type"]}},
    )
