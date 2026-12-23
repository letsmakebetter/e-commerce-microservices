"""RabbitMQ connection: publishing events and running listeners.

Rules this module follows:

- **The broker never breaks a request.** Events are sent after the change is
  committed to PostgreSQL. If RabbitMQ is down the change still succeeds, a
  warning is logged, and the search index can be rebuilt with
  POST /api/v1/index/reindex.
- **Start-up does not wait for RabbitMQ.** The connection is opened in the
  background and retried, so the containers can start in any order.
- **A message that keeps failing is not lost.** It is retried once, then moved
  to a ".dead" queue where it can be looked at in the RabbitMQ UI.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

import aio_pika
from aio_pika import DeliveryMode, ExchangeType, Message
from aio_pika.abc import AbstractIncomingMessage

from app.core import metrics
from app.core.request_id import current_request_id
from app.settings import settings

log = logging.getLogger("product-service.messaging")

Handler = Callable[[dict], Awaitable[None]]


@dataclass
class Listener:
    queue: str
    routing_keys: tuple[str, ...]
    handler: Handler


class EventBroker:
    def __init__(self, url: str | None, exchange: str):
        self.url = url
        self.exchange_name = exchange
        self.listeners: list[Listener] = []
        self._connection = None
        self._exchange = None
        self._task: asyncio.Task | None = None

    @property
    def enabled(self) -> bool:
        return bool(self.url)

    @property
    def connected(self) -> bool:
        return (
            self._exchange is not None
            and self._connection is not None
            and not self._connection.is_closed
        )

    def listen(self, queue: str, routing_keys: tuple[str, ...], handler: Handler) -> None:
        """Register a listener before start()."""
        self.listeners.append(Listener(queue, routing_keys, handler))

    async def start(self) -> None:
        if not self.enabled:
            log.info("no RABBITMQ_URL set: events are switched off")
            return
        self._task = asyncio.create_task(self._connect_with_retry())

    async def close(self) -> None:
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):
                pass
        if self._connection is not None:
            await self._connection.close()
        self._connection = None
        self._exchange = None

    async def publish(self, event: dict) -> bool:
        """Sends one event. Returns False instead of raising when it cannot."""
        fields = {"eventType": event["type"], "eventId": event["eventId"], "productId": event.get("productId")}
        if not self.enabled:
            return False
        if not self.connected:
            metrics.EVENTS.labels(event["type"], "not_connected").inc()
            log.warning("event not sent: not connected to RabbitMQ", extra={"fields": fields})
            return False
        try:
            await self._exchange.publish(
                Message(
                    json.dumps(event).encode(),
                    content_type="application/json",
                    delivery_mode=DeliveryMode.PERSISTENT,
                    message_id=event["eventId"],
                    type=event["type"],
                    app_id=settings.service_name,
                    correlation_id=event.get("requestId"),
                ),
                routing_key=event["type"],
                # Nobody listening is fine: events are announcements.
                mandatory=False,
                timeout=5,
            )
        except Exception as error:  # noqa: BLE001 - never fail the request
            metrics.EVENTS.labels(event["type"], "failed").inc()
            log.warning("event not sent", extra={"fields": {**fields, "error": str(error)}})
            return False
        metrics.EVENTS.labels(event["type"], "sent").inc()
        log.info("event sent", extra={"fields": fields})
        return True

    async def _connect_with_retry(self) -> None:
        delay = 1
        while True:
            try:
                await self._connect()
                return
            except asyncio.CancelledError:
                raise
            except Exception as error:  # noqa: BLE001
                log.warning(
                    "RabbitMQ not reachable, trying again",
                    extra={"fields": {"error": str(error), "retryInSeconds": delay}},
                )
                await asyncio.sleep(delay)
                delay = min(delay * 2, 30)

    async def _connect(self) -> None:
        # A robust connection reconnects by itself later and declares the
        # exchanges, queues and listeners again.
        connection = await aio_pika.connect_robust(self.url, timeout=5)
        try:
            channel = await connection.channel()
            await channel.set_qos(prefetch_count=10)

            exchange = await channel.declare_exchange(
                self.exchange_name, ExchangeType.TOPIC, durable=True
            )
            dead = await channel.declare_exchange(
                f"{self.exchange_name}.dead", ExchangeType.DIRECT, durable=True
            )

            for listener in self.listeners:
                dead_queue = await channel.declare_queue(f"{listener.queue}.dead", durable=True)
                await dead_queue.bind(dead, routing_key=listener.queue)

                queue = await channel.declare_queue(
                    listener.queue,
                    durable=True,
                    arguments={
                        "x-dead-letter-exchange": dead.name,
                        "x-dead-letter-routing-key": listener.queue,
                    },
                )
                for key in listener.routing_keys:
                    await queue.bind(exchange, routing_key=key)
                await queue.consume(_on_message(listener))
        except Exception:
            await connection.close()
            raise

        self._connection = connection
        self._exchange = exchange
        log.info(
            "connected to RabbitMQ",
            extra={"fields": {
                "exchange": self.exchange_name,
                "queues": [listener.queue for listener in self.listeners],
            }},
        )


def _on_message(listener: Listener) -> Callable[[AbstractIncomingMessage], Awaitable[None]]:
    async def handle(message: AbstractIncomingMessage) -> None:
        # First failure: back in the queue for one more try. Second failure:
        # rejected, and RabbitMQ moves it to the ".dead" queue.
        async with message.process(requeue=True, reject_on_redelivered=True):
            await run_handler(listener, message.body, redelivered=bool(message.redelivered))

    return handle


async def run_handler(listener: Listener, body: bytes, *, redelivered: bool = False) -> None:
    """Decodes one message and runs the listener, with the event's request id
    in the logs. Raises if the listener fails, so the message is retried."""
    try:
        event = json.loads(body)
    except ValueError:
        log.error("message is not JSON", extra={"fields": {"queue": listener.queue}})
        raise

    token = current_request_id.set(event.get("requestId"))
    fields = {
        "queue": listener.queue,
        "eventType": event.get("type"),
        "eventId": event.get("eventId"),
        "requestId": event.get("requestId"),
        "redelivered": redelivered,
    }
    try:
        await listener.handler(event)
    except Exception:
        log.error("event handling failed", exc_info=True, extra={"fields": fields})
        raise
    finally:
        current_request_id.reset(token)


_broker: EventBroker | None = None


def get_broker() -> EventBroker:
    global _broker
    if _broker is None:
        _broker = EventBroker(settings.rabbitmq_url, settings.events_exchange)
    return _broker


def set_broker(broker) -> None:
    """Used by the tests to inject a stub."""
    global _broker
    _broker = broker
