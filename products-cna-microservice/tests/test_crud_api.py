"""API tests for the catalog endpoints, against a real PostgreSQL."""

NEW_PRODUCT = {
    "title": "Mechanical Keyboard 87 Keys",
    "description": "A compact mechanical keyboard with hot swappable switches.",
    "department": "Electronics",
    "category": "Electronics/Computers/Accessories",
    "price": 89.90,
    "stock": 12,
    "attributes": {"brand": "Lumen"},
    "variants": [{"sku": "sku-test-001", "attributes": {"color": "black"}}],
}


class TestLookupBySku:
    async def test_sku_resolves_to_its_product(self, api):
        body = (await api.get("/api/v1/products/sku/sku2442")).json()

        assert body["data"]["_id"] == "301671"

    async def test_the_deal_price_belongs_to_the_sku_on_offer(self, api):
        on_offer = (await api.get("/api/v1/products/sku/sku2441")).json()["data"]
        other_size = (await api.get("/api/v1/products/sku/sku2442")).json()["data"]

        assert (on_offer["price"], on_offer["dealPrice"]) == ("145.99", "109.49")
        assert other_size["dealPrice"] is None

    async def test_unknown_sku_is_a_404(self, api):
        response = await api.get("/api/v1/products/sku/sku-nope")

        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"


class TestCreate:
    async def test_create_returns_201_with_a_location_header(self, api):
        response = await api.post("/api/v1/products", json=NEW_PRODUCT)

        assert response.status_code == 201
        product = response.json()["data"]
        assert response.headers["location"] == f"/api/v1/products/{product['_id']}"
        assert (await api.get(f"/api/v1/products/{product['_id']}")).status_code == 200

    async def test_defaults_are_applied(self, api):
        payload = {k: v for k, v in NEW_PRODUCT.items() if k not in {"stock"}}
        product = (await api.post("/api/v1/products", json=payload)).json()["data"]

        assert product["currency"] == "USD"
        assert float(product["rating"]) == 0
        assert product["stock"] == 0

    async def test_brand_is_taken_from_attributes(self, api):
        product = (await api.post("/api/v1/products", json=NEW_PRODUCT)).json()["data"]

        assert product["brand"] == "Lumen"

    async def test_a_caller_may_choose_the_id(self, api):
        payload = {**NEW_PRODUCT, "_id": "my-own-id"}
        product = (await api.post("/api/v1/products", json=payload)).json()["data"]

        assert product["_id"] == "my-own-id"


class TestUpdate:
    async def test_put_replaces_the_product(self, api):
        payload = {**NEW_PRODUCT, "variants": [{"sku": "sku9500"}]}
        body = (await api.put("/api/v1/products/801500", json=payload)).json()

        assert body["data"]["_id"] == "801500"
        assert body["data"]["title"] == NEW_PRODUCT["title"]

    async def test_put_on_a_missing_product_is_a_404(self, api):
        assert (await api.put("/api/v1/products/nope", json=NEW_PRODUCT)).status_code == 404

    async def test_patch_changes_only_what_was_sent(self, api):
        body = (await api.patch("/api/v1/products/301671", json={"price": 99.99})).json()

        assert float(body["data"]["price"]) == 99.99
        assert body["data"]["title"] == "Evening Platform Pumps"

    async def test_patch_refreshes_last_updated(self, api):
        before = (await api.get("/api/v1/products/301671")).json()["data"]["lastUpdated"]
        after = (await api.patch("/api/v1/products/301671", json={"stock": 3})).json()["data"][
            "lastUpdated"
        ]

        assert after > before


class TestDelete:
    async def test_delete_then_gone(self, api):
        assert (await api.delete("/api/v1/products/901600")).status_code == 204
        assert (await api.get("/api/v1/products/901600")).status_code == 404

    async def test_deleting_a_product_removes_its_variants(self, api):
        await api.delete("/api/v1/products/301671")

        assert (await api.get("/api/v1/products/sku/sku2441")).status_code == 404
