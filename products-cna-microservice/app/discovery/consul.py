"""Service discovery with Consul.

On start-up the service tells Consul "product-service is at products:8000" and
asks Consul to check GET /ready every 10 seconds. Other services (the API
Gateway first of all) ask Consul where product-service is instead of having
the address written in their config. An instance that stops answering is
taken out of the answers, and removed after a minute.

Like the broker, Consul is optional: without CONSUL_URL nothing is registered,
and a Consul that is down never stops the service from starting.
"""

from __future__ import annotations

import asyncio
import logging
import random

import httpx

from app.settings import settings

log = logging.getLogger("product-service.discovery")

SERVICE_NAME = "product-service"


class ConsulRegistry:
    def __init__(self, url: str | None, *, transport: httpx.AsyncBaseTransport | None = None):
        self.url = url
        self._transport = transport
        self._task: asyncio.Task | None = None
        self.registered = False

    @property
    def enabled(self) -> bool:
        return bool(self.url)

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(base_url=self.url, timeout=3, transport=self._transport)

    def registration(self) -> dict:
        """The body Consul's agent API expects (field names are Consul's)."""
        address = settings.service_address
        port = settings.service_port
        return {
            "ID": settings.service_id,
            "Name": SERVICE_NAME,
            "Address": address,
            "Port": port,
            # "metrics" tells Prometheus to scrape this instance.
            "Tags": ["python", "fastapi", "catalog", "search", "metrics"],
            "Meta": {"version": settings.version, "metrics_path": "/metrics"},
            "Check": {
                "Name": "product-service ready",
                "HTTP": f"http://{address}:{port}/ready",
                "Method": "GET",
                "Interval": "10s",
                "Timeout": "3s",
                "DeregisterCriticalServiceAfter": "1m",
            },
        }

    async def register(self) -> bool:
        async with self._client() as client:
            response = await client.put("/v1/agent/service/register", json=self.registration())
            response.raise_for_status()
        self.registered = True
        log.info(
            "registered with Consul",
            extra={"fields": {
                "serviceId": settings.service_id,
                "address": f"{settings.service_address}:{settings.service_port}",
            }},
        )
        return True

    async def start(self) -> None:
        """Registers in the background and keeps trying until Consul answers."""
        if not self.enabled:
            log.info("no CONSUL_URL set: not registering with Consul")
            return
        self._task = asyncio.create_task(self._register_with_retry())

    async def _register_with_retry(self) -> None:
        delay = 1
        while True:
            try:
                await self.register()
                return
            except asyncio.CancelledError:
                raise
            except Exception as error:  # noqa: BLE001
                log.warning(
                    "Consul not reachable, trying again",
                    extra={"fields": {"error": str(error), "retryInSeconds": delay}},
                )
                await asyncio.sleep(delay)
                delay = min(delay * 2, 30)

    async def stop(self) -> None:
        """Deregisters, so Consul stops sending traffic here at once."""
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):
                pass
        if not (self.enabled and self.registered):
            return
        try:
            async with self._client() as client:
                response = await client.put(f"/v1/agent/service/deregister/{settings.service_id}")
                response.raise_for_status()
            self.registered = False
            log.info("deregistered from Consul", extra={"fields": {"serviceId": settings.service_id}})
        except Exception as error:  # noqa: BLE001 - shutting down anyway
            log.warning("could not deregister from Consul", extra={"fields": {"error": str(error)}})

    async def instances(self, name: str) -> list[str]:
        """Base URLs of the healthy instances of a service."""
        async with self._client() as client:
            response = await client.get(f"/v1/health/service/{name}", params={"passing": "true"})
            response.raise_for_status()
        urls = []
        for entry in response.json():
            service = entry.get("Service", {})
            # An empty service address means "the node's address".
            host = service.get("Address") or entry.get("Node", {}).get("Address")
            if host and service.get("Port"):
                urls.append(f"http://{host}:{service['Port']}")
        return urls

    async def resolve(self, name: str) -> str | None:
        """One healthy instance, picked at random to spread the load."""
        urls = await self.instances(name)
        return random.choice(urls) if urls else None


_registry: ConsulRegistry | None = None


def get_registry() -> ConsulRegistry:
    global _registry
    if _registry is None:
        _registry = ConsulRegistry(settings.consul_url)
    return _registry


def set_registry(registry) -> None:
    """Used by the tests."""
    global _registry
    _registry = registry
