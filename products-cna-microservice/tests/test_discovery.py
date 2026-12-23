"""Registering with Consul and finding services through it.

Consul is a separate server, so these tests answer its HTTP API with
httpx.MockTransport and check the exact requests the service sends.
"""

import asyncio
import json
import logging

import httpx

from app.discovery.consul import ConsulRegistry
from app.settings import settings


class FakeConsul:
    def __init__(self, healthy: list | None = None, down: bool = False):
        self.requests: list[httpx.Request] = []
        self.healthy = healthy or []
        self.down = down

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.down:
            raise httpx.ConnectError("connection refused", request=request)
        if request.url.path.startswith("/v1/health/service/"):
            return httpx.Response(200, json=self.healthy)
        return httpx.Response(200)

    def registry(self) -> ConsulRegistry:
        return ConsulRegistry("http://consul:8500", transport=httpx.MockTransport(self))


class TestRegistration:
    def test_the_registration_points_the_health_check_at_ready(self):
        body = ConsulRegistry("http://consul:8500").registration()

        assert body["Name"] == "product-service"
        assert body["ID"] == settings.service_id
        assert body["Port"] == settings.service_port
        check = body["Check"]
        assert check["HTTP"] == f"http://{settings.service_address}:{settings.service_port}/ready"
        assert check["Interval"] == "10s"
        assert check["DeregisterCriticalServiceAfter"] == "1m"

    async def test_register_calls_the_agent_api(self):
        consul = FakeConsul()
        registry = consul.registry()

        await registry.register()

        [request] = consul.requests
        assert request.method == "PUT"
        assert request.url.path == "/v1/agent/service/register"
        assert json.loads(request.content)["Name"] == "product-service"
        assert registry.registered is True

    async def test_stop_deregisters(self):
        consul = FakeConsul()
        registry = consul.registry()
        await registry.register()

        await registry.stop()

        assert consul.requests[-1].method == "PUT"
        assert consul.requests[-1].url.path == f"/v1/agent/service/deregister/{settings.service_id}"
        assert registry.registered is False

    async def test_stop_does_nothing_if_never_registered(self):
        consul = FakeConsul()

        await consul.registry().stop()

        assert consul.requests == []

    async def test_without_a_url_nothing_is_registered(self):
        registry = ConsulRegistry(None)

        await registry.start()
        await registry.stop()

        assert registry.enabled is False

    async def test_start_keeps_trying_while_consul_is_down(self, monkeypatch, caplog):
        consul = FakeConsul(down=True)
        registry = consul.registry()
        real_sleep = asyncio.sleep

        async def no_wait(_seconds):
            await real_sleep(0)

        monkeypatch.setattr("app.discovery.consul.asyncio.sleep", no_wait)
        caplog.set_level(logging.WARNING, logger="product-service.discovery")

        await registry.start()
        for _ in range(50):
            if len(consul.requests) >= 3:
                break
            await real_sleep(0)
        await registry.stop()

        assert len(consul.requests) >= 3
        assert registry.registered is False
        assert any("trying again" in record.getMessage() for record in caplog.records)

    async def test_start_registers_once_consul_answers(self):
        consul = FakeConsul()
        registry = consul.registry()

        await registry.start()
        await asyncio.wait_for(registry._task, timeout=2)

        assert registry.registered is True


class TestLookup:
    HEALTHY = [
        {"Node": {"Address": "10.0.0.5"}, "Service": {"Address": "products", "Port": 8000}},
        # An empty service address means the node's address.
        {"Node": {"Address": "10.0.0.6"}, "Service": {"Address": "", "Port": 8001}},
    ]

    async def test_instances_asks_for_passing_ones_only(self):
        consul = FakeConsul(healthy=self.HEALTHY)

        urls = await consul.registry().instances("product-service")

        assert urls == ["http://products:8000", "http://10.0.0.6:8001"]
        [request] = consul.requests
        assert request.url.path == "/v1/health/service/product-service"
        assert request.url.params["passing"] == "true"

    async def test_resolve_picks_one_healthy_instance(self):
        consul = FakeConsul(healthy=self.HEALTHY)

        url = await consul.registry().resolve("product-service")

        assert url in {"http://products:8000", "http://10.0.0.6:8001"}

    async def test_resolve_returns_none_when_nothing_is_healthy(self):
        consul = FakeConsul(healthy=[])

        assert await consul.registry().resolve("order-service") is None
