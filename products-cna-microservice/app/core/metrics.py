"""Prometheus metrics, served at GET /metrics.

Prometheus finds this service through Consul (it is registered with the tag
"metrics") and reads /metrics every 15 seconds. Grafana draws the charts.

Labels are kept to a few fixed values. The route label is the route template
("/api/v1/products/{product_id}"), never the real path, so a million product
ids do not become a million time series.
"""

from __future__ import annotations

from fastapi import APIRouter, Response
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
from starlette.requests import Request

HTTP_REQUESTS = Counter(
    "http_requests_total",
    "HTTP requests answered, by route and status code",
    ["method", "route", "status"],
)
HTTP_DURATION = Histogram(
    "http_request_duration_seconds",
    "Time to answer an HTTP request",
    ["method", "route"],
    buckets=(0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5),
)
EVENTS = Counter(
    "product_events_total",
    "Product events by type and result (sent, failed, not_connected)",
    ["type", "result"],
)
SEARCH_SYNC = Counter(
    "search_sync_total",
    "Search index updates made from events, by result (indexed, removed, failed)",
    ["result"],
)
STOCK_REJECTED = Counter(
    "stock_reservations_rejected_total",
    "Stock reservations refused because there were not enough units",
)

# Scraped all the time; counting them would only add noise.
NOT_COUNTED = {"/metrics"}


def route_of(request: Request) -> str:
    """The route template that matched, or "unmatched" for unknown paths."""
    route = request.scope.get("route")
    return getattr(route, "path", None) or "unmatched"


def observe_request(request: Request, status: int, seconds: float) -> None:
    if request.url.path in NOT_COUNTED:
        return
    route = route_of(request)
    HTTP_REQUESTS.labels(request.method, route, str(status)).inc()
    HTTP_DURATION.labels(request.method, route).observe(seconds)


router = APIRouter(tags=["System"])


@router.get("/metrics", include_in_schema=False)
async def metrics() -> Response:
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
