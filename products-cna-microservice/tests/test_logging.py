"""The request log: one JSON line per request, carrying the request id, so the
same request can be found in every service from Grafana."""

import json
import logging

from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.core.errors import register_error_handlers
from app.core.log import JsonFormatter
from app.core.request_id import RequestIdMiddleware

ACCESS = "product-service.access"


def _request_lines(caplog):
    return [r for r in caplog.records if r.name == ACCESS]


class TestRequestLog:
    async def test_each_request_is_logged_with_its_request_id(self, api, caplog):
        caplog.set_level(logging.INFO, logger=ACCESS)

        response = await api.get(
            "/api/v1/products?limit=2", headers={"X-Request-Id": "trace-me-456"}
        )

        [line] = _request_lines(caplog)
        assert line.levelno == logging.INFO
        assert line.fields["requestId"] == "trace-me-456"
        assert line.fields["requestId"] == response.headers["x-request-id"]
        assert line.fields["method"] == "GET"
        assert line.fields["path"] == "/api/v1/products?limit=2"
        assert line.fields["status"] == 200
        assert line.fields["durationMs"] >= 0

    async def test_a_not_found_is_logged_with_its_status(self, api, caplog):
        caplog.set_level(logging.INFO, logger=ACCESS)

        await api.get("/api/v1/products/does-not-exist")

        [line] = _request_lines(caplog)
        assert line.fields["status"] == 404

    async def test_the_user_id_from_the_gateway_is_kept(self, api, caplog):
        caplog.set_level(logging.INFO, logger=ACCESS)

        await api.get("/api/v1/products", headers={"X-User-Id": "user-42"})

        [line] = _request_lines(caplog)
        assert line.fields["userId"] == "user-42"

    async def test_health_checks_stay_out_of_the_info_log(self, api, caplog):
        caplog.set_level(logging.INFO, logger=ACCESS)

        await api.get("/ready")

        assert _request_lines(caplog) == []

    async def test_health_checks_show_up_at_debug(self, api, caplog):
        caplog.set_level(logging.DEBUG, logger=ACCESS)

        await api.get("/ready")

        [line] = _request_lines(caplog)
        assert line.levelno == logging.DEBUG


class TestUnexpectedErrors:
    """A crash is logged with the stack trace and the request id, while the
    client still only sees the safe error envelope."""

    @staticmethod
    def _crashing_app() -> FastAPI:
        app = FastAPI()
        app.add_middleware(RequestIdMiddleware)
        register_error_handlers(app)

        @app.get("/boom")
        async def boom():
            raise RuntimeError("database driver said something secret")

        return app

    async def test_a_crash_is_logged_but_not_shown_to_the_client(self, caplog):
        caplog.set_level(logging.INFO)
        transport = ASGITransport(app=self._crashing_app(), raise_app_exceptions=False)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get("/boom", headers={"X-Request-Id": "crash-1"})

        assert response.status_code == 500
        assert "secret" not in response.text

        [error] = [r for r in caplog.records if r.getMessage() == "unexpected error"]
        assert error.levelno == logging.ERROR
        assert error.fields["requestId"] == "crash-1"
        assert error.exc_info is not None

        [line] = _request_lines(caplog)
        assert line.levelno == logging.ERROR
        assert line.fields["status"] == 500


class TestJsonFormatter:
    def _format(self, **kwargs) -> dict:
        record = logging.LogRecord(
            "product-service.access", logging.INFO, __file__, 1, "request", None, None
        )
        for key, value in kwargs.items():
            setattr(record, key, value)
        return json.loads(JsonFormatter().format(record))

    def test_a_line_has_the_shared_fields(self):
        line = self._format()

        assert line["service"] == "product-service"
        assert line["level"] == "info"
        assert line["message"] == "request"
        assert line["time"].endswith("Z")

    def test_extra_fields_go_to_the_top_level(self):
        line = self._format(fields={"requestId": "abc", "status": 201})

        assert line["requestId"] == "abc"
        assert line["status"] == 201
