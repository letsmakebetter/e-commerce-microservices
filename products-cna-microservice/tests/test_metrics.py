"""Prometheus metrics at GET /metrics."""

from prometheus_client import REGISTRY

from app.discovery.consul import ConsulRegistry
from app.messaging import broker as broker_module
from app.messaging import search_sync
from app.messaging.broker import EventBroker
from app.messaging.events import product_event


def value(name: str, **labels) -> float:
    return REGISTRY.get_sample_value(name, labels) or 0.0


NEW_PRODUCT = {
    "title": "Metric Test Mug",
    "department": "Home",
    "category": "Home/Kitchen",
    "price": 9.99,
    "stock": 1,
    "variants": [{"sku": "sku-metric-1"}],
}


class TestHttpMetrics:
    async def test_metrics_are_served_in_prometheus_format(self, api):
        response = await api.get("/metrics")

        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/plain")
        assert "http_requests_total" in response.text
        assert "# HELP product_events_total" in response.text

    async def test_requests_are_counted_by_route_template(self, api):
        labels = {"method": "GET", "route": "/api/v1/products/{product_id}", "status": "404"}
        before = value("http_requests_total", **labels)

        await api.get("/api/v1/products/no-such-1")
        await api.get("/api/v1/products/no-such-2")

        # Two different ids, one time series.
        assert value("http_requests_total", **labels) == before + 2

    async def test_durations_are_recorded(self, api):
        labels = {"method": "GET", "route": "/api/v1/products"}
        before = value("http_request_duration_seconds_count", **labels)

        await api.get("/api/v1/products")

        assert value("http_request_duration_seconds_count", **labels) == before + 1

    async def test_unknown_paths_share_one_label(self, api):
        labels = {"method": "GET", "route": "unmatched", "status": "404"}
        before = value("http_requests_total", **labels)

        await api.get("/no/such/path/42")

        assert value("http_requests_total", **labels) == before + 1

    async def test_scraping_metrics_is_not_counted(self, api):
        await api.get("/metrics")
        before = value("http_requests_total", method="GET", route="/metrics", status="200")

        await api.get("/metrics")

        assert value("http_requests_total", method="GET", route="/metrics", status="200") == before == 0


class TestBusinessMetrics:
    async def test_a_refused_reservation_is_counted(self, api):
        product = (await api.post("/api/v1/products", json=NEW_PRODUCT)).json()["data"]
        before = value("stock_reservations_rejected_total")

        response = await api.post(f"/api/v1/products/{product['_id']}/stock", json={"delta": -5})

        assert response.status_code == 409
        assert value("stock_reservations_rejected_total") == before + 1

    async def test_events_not_sent_are_counted(self, api):
        broker_module.set_broker(EventBroker("amqp://guest:guest@rabbitmq:5672/", "ecommerce.events"))
        before = value("product_events_total", type="product.created", result="not_connected")
        try:
            await api.post("/api/v1/products", json=NEW_PRODUCT)
        finally:
            broker_module.set_broker(None)

        assert value("product_events_total", type="product.created", result="not_connected") == before + 1

    async def test_search_sync_results_are_counted(self, api, fake_search):
        before = value("search_sync_total", result="removed")

        await search_sync.handle(product_event("product.deleted", "gone"))

        assert value("search_sync_total", result="removed") == before + 1


class TestPrometheusFindsTheService:
    def test_the_consul_registration_asks_to_be_scraped(self):
        body = ConsulRegistry("http://consul:8500").registration()

        assert "metrics" in body["Tags"]
        assert body["Meta"]["metrics_path"] == "/metrics"
