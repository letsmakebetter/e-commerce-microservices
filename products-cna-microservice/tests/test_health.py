"""Health and readiness, plus the request id every response carries."""


class TestHealth:
    async def test_health_reports_both_dependencies(self, api, fake_search):
        response = await api.get("/health")

        assert response.status_code == 200
        body = response.json()
        assert body["service"] == "product-service"
        assert body["dependencies"] == {"postgresql": "up", "elasticsearch": "up"}

    async def test_health_is_degraded_without_elasticsearch(self, api, fake_search):
        fake_search.pingable = False

        response = await api.get("/health")

        assert response.status_code == 503
        assert response.json()["status"] == "degraded"
        assert response.json()["dependencies"]["elasticsearch"] == "down"

    async def test_ready_only_needs_the_database(self, api, fake_search):
        fake_search.pingable = False

        response = await api.get("/ready")

        assert response.status_code == 200
        assert response.json() == {"ready": True}

    async def test_every_response_carries_a_request_id(self, api):
        response = await api.get("/ready")
        assert response.headers["x-request-id"]

    async def test_an_incoming_request_id_is_kept(self, api):
        response = await api.get("/ready", headers={"X-Request-Id": "trace-me-123"})
        assert response.headers["x-request-id"] == "trace-me-123"
