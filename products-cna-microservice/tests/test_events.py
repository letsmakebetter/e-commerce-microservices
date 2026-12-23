"""Product events over RabbitMQ.

RabbitMQ is a separate server, so the API tests use a stub broker that
records what would have been sent. The EventBroker class itself is tested
against a stub exchange, which checks the exact message it hands to RabbitMQ.
"""

import asyncio
import json
import logging

import pytest
from aio_pika import DeliveryMode

from app.core.request_id import current_request_id
from app.messaging import broker as broker_module
from app.messaging import search_sync
from app.messaging.broker import EventBroker, Listener, run_handler
from app.messaging.events import product_event

NEW_PRODUCT = {
    "title": "Event Test Lamp",
    "department": "Home",
    "category": "Home/Lighting",
    "price": 25.50,
    "stock": 3,
    "variants": [{"sku": "sku-event-1"}],
}


class FakeBroker:
    enabled = True
    connected = True

    def __init__(self):
        self.events: list[dict] = []

    async def publish(self, event: dict) -> bool:
        self.events.append(event)
        return True

    def types(self) -> list[str]:
        return [event["type"] for event in self.events]


@pytest.fixture
def fake_broker():
    fake = FakeBroker()
    broker_module.set_broker(fake)
    yield fake
    broker_module.set_broker(None)


async def _create(api, **changes) -> dict:
    response = await api.post("/api/v1/products", json={**NEW_PRODUCT, **changes})
    assert response.status_code == 201
    return response.json()["data"]


class TestEventsAreSent:
    async def test_creating_a_product_sends_product_created(self, api, fake_broker):
        product = await _create(api)

        [event] = fake_broker.events
        assert event["type"] == "product.created"
        assert event["productId"] == product["_id"]
        assert event["source"] == "product-service"
        assert event["data"] == {"title": "Event Test Lamp", "price": "25.50", "currency": "USD", "stock": 3}
        assert event["eventId"] and event["occurredAt"].endswith("Z")

    async def test_the_request_id_travels_with_the_event(self, api, fake_broker):
        await api.post("/api/v1/products", json=NEW_PRODUCT, headers={"X-Request-Id": "trace-ev-1"})

        assert fake_broker.events[0]["requestId"] == "trace-ev-1"

    async def test_put_and_patch_send_product_updated(self, api, fake_broker):
        product = await _create(api)
        product_id = product["_id"]

        await api.put(f"/api/v1/products/{product_id}", json={**NEW_PRODUCT, "price": 30})
        await api.patch(f"/api/v1/products/{product_id}", json={"title": "Renamed Lamp"})

        assert fake_broker.types() == ["product.created", "product.updated", "product.updated"]
        assert fake_broker.events[-1]["data"]["title"] == "Renamed Lamp"

    async def test_deleting_sends_product_deleted(self, api, fake_broker):
        product = await _create(api)

        await api.delete(f"/api/v1/products/{product['_id']}")

        assert fake_broker.types()[-1] == "product.deleted"
        assert fake_broker.events[-1]["productId"] == product["_id"]

    async def test_reserving_stock_sends_stock_changed(self, api, fake_broker):
        product = await _create(api)

        await api.post(f"/api/v1/products/{product['_id']}/stock", json={"delta": -1})

        event = fake_broker.events[-1]
        assert event["type"] == "product.stock_changed"
        assert event["data"] == {"stock": 2, "delta": -1}

    async def test_selling_the_last_unit_also_sends_out_of_stock(self, api, fake_broker):
        product = await _create(api)

        await api.post(f"/api/v1/products/{product['_id']}/stock", json={"delta": -3})

        assert fake_broker.types()[-2:] == ["product.stock_changed", "product.out_of_stock"]

    async def test_a_restock_does_not_send_out_of_stock(self, api, fake_broker):
        product = await _create(api, stock=0)

        await api.post(f"/api/v1/products/{product['_id']}/stock", json={"delta": 5})

        assert "product.out_of_stock" not in fake_broker.types()

    async def test_a_rejected_change_sends_nothing(self, api, fake_broker):
        await _create(api)
        fake_broker.events.clear()

        duplicate = await api.post("/api/v1/products", json=NEW_PRODUCT)
        oversell = await api.post("/api/v1/products/does-not-exist/stock", json={"delta": -1})

        assert duplicate.status_code == 409
        assert oversell.status_code == 404
        assert fake_broker.events == []

    async def test_reading_sends_nothing(self, api, fake_broker):
        await api.get("/api/v1/products")

        assert fake_broker.events == []


class TestBrokerDown:
    async def test_the_change_still_succeeds_when_rabbitmq_is_down(self, api, caplog):
        # Enabled but never connected: what happens while RabbitMQ is down.
        broker_module.set_broker(EventBroker("amqp://guest:guest@rabbitmq:5672/", "ecommerce.events"))
        caplog.set_level(logging.WARNING, logger="product-service.messaging")
        try:
            response = await api.post("/api/v1/products", json=NEW_PRODUCT)
        finally:
            broker_module.set_broker(None)

        assert response.status_code == 201
        assert any("not connected" in record.getMessage() for record in caplog.records)

    async def test_health_reports_rabbitmq_down(self, api, fake_search):
        broker_module.set_broker(EventBroker("amqp://guest:guest@rabbitmq:5672/", "ecommerce.events"))
        try:
            response = await api.get("/health")
        finally:
            broker_module.set_broker(None)

        assert response.status_code == 503
        assert response.json()["status"] == "degraded"
        assert response.json()["dependencies"]["rabbitmq"] == "down"

    async def test_health_has_no_rabbitmq_entry_when_it_is_not_used(self, api, fake_search):
        response = await api.get("/health")

        assert "rabbitmq" not in response.json()["dependencies"]


class FakeExchange:
    def __init__(self, error: Exception | None = None):
        self.sent: list[tuple] = []
        self.error = error

    async def publish(self, message, routing_key, **kwargs):
        if self.error:
            raise self.error
        self.sent.append((message, routing_key, kwargs))


class FakeConnection:
    is_closed = False

    async def close(self):
        self.is_closed = True


def _connected_broker(exchange: FakeExchange) -> EventBroker:
    broker = EventBroker("amqp://guest:guest@rabbitmq:5672/", "ecommerce.events")
    broker._connection = FakeConnection()
    broker._exchange = exchange
    return broker


class TestEventBroker:
    async def test_publish_sends_a_persistent_json_message(self):
        exchange = FakeExchange()
        broker = _connected_broker(exchange)
        token = current_request_id.set("trace-pub-1")
        try:
            event = product_event("product.updated", "p-1", {"stock": 4})
        finally:
            current_request_id.reset(token)

        assert await broker.publish(event) is True

        [(message, routing_key, kwargs)] = exchange.sent
        assert routing_key == "product.updated"
        assert json.loads(message.body) == event
        assert message.content_type == "application/json"
        assert message.delivery_mode == DeliveryMode.PERSISTENT
        assert message.message_id == event["eventId"]
        assert message.correlation_id == "trace-pub-1"
        assert kwargs["mandatory"] is False

    async def test_a_failing_publish_returns_false_instead_of_raising(self, caplog):
        broker = _connected_broker(FakeExchange(error=ConnectionError("channel closed")))
        caplog.set_level(logging.WARNING, logger="product-service.messaging")

        assert await broker.publish(product_event("product.deleted", "p-1")) is False
        assert any(record.getMessage() == "event not sent" for record in caplog.records)

    async def test_without_a_url_the_broker_is_off(self):
        broker = EventBroker(None, "ecommerce.events")
        await broker.start()

        assert broker.enabled is False
        assert await broker.publish(product_event("product.created", "p-1")) is False

    async def test_start_keeps_retrying_until_closed(self, monkeypatch, caplog):
        """RabbitMQ may start after the service: keep trying in the background."""
        attempts = 0
        tried_three_times = asyncio.Event()
        real_sleep = asyncio.sleep

        async def refuse(*_args, **_kwargs):
            nonlocal attempts
            attempts += 1
            if attempts >= 3:
                tried_three_times.set()
            raise ConnectionError("connection refused")

        async def no_wait(_seconds):
            await real_sleep(0)

        monkeypatch.setattr(broker_module.aio_pika, "connect_robust", refuse)
        monkeypatch.setattr(broker_module.asyncio, "sleep", no_wait)
        caplog.set_level(logging.WARNING, logger="product-service.messaging")

        broker = EventBroker("amqp://guest:guest@rabbitmq:5672/", "ecommerce.events")
        await broker.start()
        await asyncio.wait_for(tried_three_times.wait(), timeout=2)
        await broker.close()

        assert broker.connected is False
        assert any("trying again" in record.getMessage() for record in caplog.records)


class TestListeners:
    async def test_the_handler_gets_the_event_and_its_request_id(self):
        seen = {}

        async def handler(event):
            seen["event"] = event
            seen["requestId"] = current_request_id.get()

        listener = Listener("q", ("product.#",), handler)
        event = {"type": "product.created", "eventId": "e-1", "requestId": "trace-l-1", "productId": "p-1"}

        await run_handler(listener, json.dumps(event).encode())

        assert seen == {"event": event, "requestId": "trace-l-1"}
        assert current_request_id.get() is None

    async def test_a_failing_handler_raises_so_the_message_is_retried(self, caplog):
        async def handler(_event):
            raise RuntimeError("elasticsearch is down")

        listener = Listener("q", ("product.#",), handler)
        caplog.set_level(logging.ERROR, logger="product-service.messaging")

        with pytest.raises(RuntimeError):
            await run_handler(listener, b'{"type": "product.updated", "eventId": "e-2"}')
        assert any(record.getMessage() == "event handling failed" for record in caplog.records)

    async def test_a_message_that_is_not_json_raises(self):
        async def handler(_event):
            raise AssertionError("must not be called")

        with pytest.raises(ValueError):
            await run_handler(Listener("q", ("product.#",), handler), b"not json")


class TestSearchSync:
    async def test_a_changed_product_is_indexed_from_postgresql(self, api, fake_search):
        product = await _create(api)

        await search_sync.handle(product_event("product.updated", product["_id"]))

        [call] = [c for c in fake_search.calls if c[0] == "index"]
        assert call[2]["id"] == product["_id"]
        assert call[2]["document"]["title"] == "Event Test Lamp"

    async def test_a_deleted_product_is_removed_from_the_index(self, api, fake_search):
        await search_sync.handle(product_event("product.deleted", "gone-for-good"))

        assert ("delete", "products", {"id": "gone-for-good"}) in fake_search.calls

    async def test_an_old_event_cannot_bring_back_a_deleted_product(self, api, fake_search):
        """Events can arrive late. The listener copies what PostgreSQL holds
        now, so a late "updated" for a deleted product removes it."""
        product = await _create(api)
        await api.delete(f"/api/v1/products/{product['_id']}")

        await search_sync.handle(product_event("product.updated", product["_id"]))

        assert ("delete", "products", {"id": product["_id"]}) in fake_search.calls
        assert not [c for c in fake_search.calls if c[0] == "index"]

    async def test_the_listener_creates_the_index_when_missing(self, api, fake_search):
        fake_search.index_exists = False

        await search_sync.handle(product_event("product.deleted", "x"))

        assert fake_search.calls[0][0] == "indices.create"


class FakeQueue:
    def __init__(self, name, arguments):
        self.name = name
        self.arguments = arguments
        self.bindings: list[tuple] = []
        self.callback = None

    async def bind(self, exchange, routing_key=None, **_kwargs):
        self.bindings.append((exchange.name, routing_key))

    async def consume(self, callback, **_kwargs):
        self.callback = callback


class FakeNamedExchange:
    def __init__(self, name, kind):
        self.name = name
        self.kind = kind


class FakeChannel:
    def __init__(self):
        self.exchanges: dict[str, FakeNamedExchange] = {}
        self.queues: dict[str, FakeQueue] = {}

    async def set_qos(self, **_kwargs):
        pass

    async def declare_exchange(self, name, kind, durable=False, **_kwargs):
        assert durable
        self.exchanges[name] = FakeNamedExchange(name, kind)
        return self.exchanges[name]

    async def declare_queue(self, name, durable=False, arguments=None, **_kwargs):
        assert durable
        self.queues[name] = FakeQueue(name, arguments)
        return self.queues[name]


class FakeRobustConnection(FakeConnection):
    def __init__(self):
        self.channel_ = FakeChannel()

    async def channel(self):
        return self.channel_


class FakeIncoming:
    def __init__(self, body: bytes, redelivered: bool = False):
        self.body = body
        self.redelivered = redelivered
        self.processed = False
        self.outcome = None

    def process(self, requeue=False, reject_on_redelivered=False, ignore_processed=False):
        from aio_pika.message import ProcessContext

        return ProcessContext(
            self,
            requeue=requeue,
            reject_on_redelivered=reject_on_redelivered,
            ignore_processed=ignore_processed,
        )

    async def ack(self):
        self.outcome = "ack"

    async def reject(self, requeue=False):
        self.outcome = "requeue" if requeue else "dead"


class TestRabbitMqSetup:
    async def _connected(self, monkeypatch, handler=None) -> FakeRobustConnection:
        connection = FakeRobustConnection()

        async def connect(*_args, **_kwargs):
            return connection

        async def default_handler(_event):
            pass

        monkeypatch.setattr(broker_module.aio_pika, "connect_robust", connect)
        broker = EventBroker("amqp://guest:guest@rabbitmq:5672/", "ecommerce.events")
        broker.listen(search_sync.QUEUE, search_sync.ROUTING_KEYS, handler or default_handler)
        await broker._connect()
        assert broker.connected
        return connection

    async def test_the_exchanges_and_queues_are_declared(self, monkeypatch):
        channel = (await self._connected(monkeypatch)).channel_

        assert channel.exchanges["ecommerce.events"].kind.value == "topic"
        assert channel.exchanges["ecommerce.events.dead"].kind.value == "direct"

        queue = channel.queues["product-service.search-index"]
        assert queue.arguments == {
            "x-dead-letter-exchange": "ecommerce.events.dead",
            "x-dead-letter-routing-key": "product-service.search-index",
        }
        assert ("ecommerce.events", "product.created") in queue.bindings
        assert ("ecommerce.events", "product.deleted") in queue.bindings

        dead = channel.queues["product-service.search-index.dead"]
        assert dead.bindings == [("ecommerce.events.dead", "product-service.search-index")]

    async def test_a_handled_message_is_acknowledged(self, monkeypatch):
        channel = (await self._connected(monkeypatch)).channel_
        message = FakeIncoming(json.dumps(product_event("product.updated", "p-1")).encode())

        await channel.queues["product-service.search-index"].callback(message)

        assert message.outcome == "ack"

    async def test_a_failure_is_retried_once_then_dead_lettered(self, monkeypatch):
        async def failing(_event):
            raise RuntimeError("elasticsearch is down")

        channel = (await self._connected(monkeypatch, failing)).channel_
        callback = channel.queues["product-service.search-index"].callback
        body = json.dumps(product_event("product.updated", "p-1")).encode()

        first = FakeIncoming(body)
        with pytest.raises(RuntimeError):
            await callback(first)
        second = FakeIncoming(body, redelivered=True)
        with pytest.raises(RuntimeError):
            await callback(second)

        assert first.outcome == "requeue"
        assert second.outcome == "dead"
