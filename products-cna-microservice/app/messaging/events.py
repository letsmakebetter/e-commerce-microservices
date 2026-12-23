"""The product events this service publishes to RabbitMQ.

Documented for the other services in docs/api-contracts/events.md.

Events are small notifications ("product 42 changed"), not full copies of the
product. A listener that needs the details reads them from this service's API,
so it always sees the current state, even if events arrive out of order.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from app.core.request_id import current_request_id
from app.settings import settings

PRODUCT_CREATED = "product.created"
PRODUCT_UPDATED = "product.updated"
PRODUCT_DELETED = "product.deleted"
PRODUCT_STOCK_CHANGED = "product.stock_changed"
PRODUCT_OUT_OF_STOCK = "product.out_of_stock"

ALL_PRODUCT_EVENTS = (
    PRODUCT_CREATED,
    PRODUCT_UPDATED,
    PRODUCT_DELETED,
    PRODUCT_STOCK_CHANGED,
    PRODUCT_OUT_OF_STOCK,
)


def product_event(event_type: str, product_id: str, data: dict | None = None) -> dict:
    """Builds one event. The routing key in RabbitMQ is the event type."""
    return {
        "eventId": str(uuid.uuid4()),
        "type": event_type,
        "occurredAt": datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z"),
        "source": settings.service_name,
        "requestId": current_request_id.get(),
        "productId": product_id,
        "data": data or {},
    }


def product_summary(product) -> dict:
    """The few fields most listeners need without calling back."""
    return {
        "title": product.title,
        "price": str(product.price),
        "currency": product.currency,
        "stock": product.stock,
    }
