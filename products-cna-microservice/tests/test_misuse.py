"""What happens when a real person uses the site in an unusual way.

The classic case is a shopper double-clicking the pay button. The catalog
service sees the same thing as a repeated request: the same create submitted
twice, the same item reserved twice, the same delete clicked twice. None of
those may corrupt the catalog or oversell stock.
"""

import asyncio

PRODUCT = {
    "title": "Stress Test Product",
    "department": "Electronics",
    "category": "Electronics/Testing",
    "price": 10.00,
    "stock": 5,
    "variants": [{"sku": "sku-misuse-1"}],
}


class TestDoubleClick:
    async def test_submitting_the_same_new_product_twice_is_rejected_once(self, api):
        """Double-clicking "save" must not create two products with the same sku."""
        first = await api.post("/api/v1/products", json=PRODUCT)
        second = await api.post("/api/v1/products", json=PRODUCT)

        assert first.status_code == 201
        assert second.status_code == 409
        assert second.json()["error"]["code"] == "CONFLICT"
        assert "sku-misuse-1" in second.json()["error"]["message"]

    async def test_submitting_the_same_id_twice_is_rejected_once(self, api):
        payload = {**PRODUCT, "_id": "fixed-id"}
        first = await api.post("/api/v1/products", json=payload)
        second = await api.post(
            "/api/v1/products", json={**payload, "variants": [{"sku": "sku-misuse-2"}]}
        )

        assert first.status_code == 201
        assert second.status_code == 409
        assert second.json()["error"]["code"] == "CONFLICT"

    async def test_double_clicking_delete_gives_404_the_second_time(self, api):
        assert (await api.delete("/api/v1/products/901600")).status_code == 204
        second = await api.delete("/api/v1/products/901600")

        assert second.status_code == 404
        assert second.json()["error"]["code"] == "NOT_FOUND"

    async def test_two_identical_requests_at_the_same_time_create_one_product(self, api):
        """Not a double click but a genuine race: both requests are in flight
        before either has finished."""
        first, second = await asyncio.gather(
            api.post("/api/v1/products", json=PRODUCT),
            api.post("/api/v1/products", json=PRODUCT),
            return_exceptions=True,
        )
        statuses = sorted(
            response.status_code for response in (first, second) if hasattr(response, "status_code")
        )

        listing = (await api.get("/api/v1/products?q=Stress Test Product")).json()
        assert listing["pagination"]["total"] == 1, "the catalog must not hold a duplicate"
        assert 201 in statuses


class TestInventoryMisuse:
    async def test_reserving_twice_takes_stock_twice(self, api):
        await api.post("/api/v1/products/501201/stock", json={"delta": -1})
        body = (await api.post("/api/v1/products/501201/stock", json={"delta": -1})).json()

        assert body["data"]["stock"] == 16  # started at 18

    async def test_cannot_reserve_more_than_is_in_stock(self, api):
        response = await api.post("/api/v1/products/501201/stock", json={"delta": -19})

        assert response.status_code == 409
        assert response.json()["error"]["code"] == "CONFLICT"
        assert response.json()["error"]["details"] == {"requested": 19, "available": 18}

    async def test_stock_never_goes_below_zero_however_often_it_is_clicked(self, api):
        for _ in range(25):
            await api.post("/api/v1/products/501201/stock", json={"delta": -1})

        product = (await api.get("/api/v1/products/501201")).json()["data"]
        assert product["stock"] == 0

    async def test_concurrent_reservations_cannot_oversell(self, api):
        """Ten shoppers hit "buy" at the same moment on an item with 18 left."""
        await asyncio.gather(
            *[api.post("/api/v1/products/501201/stock", json={"delta": -3}) for _ in range(10)],
            return_exceptions=True,
        )

        product = (await api.get("/api/v1/products/501201")).json()["data"]
        assert product["stock"] >= 0, "stock went negative: the catalog oversold"

    async def test_restocking_works(self, api):
        body = (await api.post("/api/v1/products/501201/stock", json={"delta": 5})).json()
        assert body["data"]["stock"] == 23

    async def test_a_zero_change_is_rejected(self, api):
        response = await api.post("/api/v1/products/501201/stock", json={"delta": 0})

        assert response.status_code == 400
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"

    async def test_stock_on_a_missing_product_is_a_404(self, api):
        assert (
            await api.post("/api/v1/products/nope/stock", json={"delta": -1})
        ).status_code == 404


class TestRepeatedEdits:
    async def test_editing_the_same_product_many_times_keeps_the_last_value(self, api):
        for price in [10, 20, 30, 40]:
            await api.patch("/api/v1/products/301671", json={"price": price})

        product = (await api.get("/api/v1/products/301671")).json()["data"]
        assert float(product["price"]) == 40

    async def test_concurrent_edits_leave_a_valid_product(self, api):
        await asyncio.gather(
            *[api.patch("/api/v1/products/301671", json={"price": price}) for price in range(1, 11)],
            return_exceptions=True,
        )

        product = (await api.get("/api/v1/products/301671")).json()["data"]
        assert 1 <= float(product["price"]) <= 10
        assert product["title"] == "Evening Platform Pumps"


class TestOddInput:
    async def test_asking_for_a_page_past_the_end_returns_an_empty_list(self, api):
        body = (await api.get("/api/v1/products?page=9999")).json()

        assert body["data"] == []
        assert body["pagination"]["hasNextPage"] is False

    async def test_a_huge_limit_is_capped_rather_than_refused(self, api):
        body = (await api.get("/api/v1/products?limit=100000")).json()

        assert body["pagination"]["limit"] == 100

    async def test_zero_and_negative_paging_values_are_refused(self, api):
        assert (await api.get("/api/v1/products?limit=0")).status_code == 400
        assert (await api.get("/api/v1/products?page=-1")).status_code == 400

    async def test_non_numeric_paging_values_are_refused(self, api):
        response = await api.get("/api/v1/products?page=abc")

        assert response.status_code == 400
        assert response.json()["error"]["details"][0]["field"] == "page"

    async def test_percent_sign_is_searched_literally(self, api):
        """A bare % is a SQL LIKE wildcard. Unescaped it would match the whole
        catalog, which looks to the shopper like the filter is broken."""
        body = (await api.get("/api/v1/products?q=%")).json()

        assert body["pagination"]["total"] == 0

    async def test_underscore_is_searched_literally(self, api):
        body = (await api.get("/api/v1/products?q=_")).json()

        assert body["pagination"]["total"] == 0

    async def test_category_wildcards_are_escaped_too(self, api):
        body = (await api.get("/api/v1/products?category=%")).json()

        assert body["pagination"]["total"] == 0

    async def test_sql_injection_is_just_text(self, api):
        response = await api.get("/api/v1/products?q='; DROP TABLE products; --")

        assert response.status_code == 200
        assert response.json()["pagination"]["total"] == 0
        # The catalog is still there.
        assert (await api.get("/api/v1/products")).json()["pagination"]["total"] == 12

    async def test_a_title_longer_than_the_limit_is_refused(self, api):
        response = await api.post("/api/v1/products", json={**PRODUCT, "title": "x" * 201})

        assert response.status_code == 400
        assert response.json()["error"]["details"][0]["field"] == "title"

    async def test_emoji_and_non_latin_titles_are_accepted(self, api):
        payload = {**PRODUCT, "title": "Çay Bardağı 🍵", "variants": [{"sku": "sku-unicode"}]}
        product = (await api.post("/api/v1/products", json=payload)).json()["data"]

        assert product["title"] == "Çay Bardağı 🍵"
        found = (await api.get("/api/v1/products?q=Bardağı")).json()
        assert found["pagination"]["total"] == 1

    async def test_a_negative_price_is_refused(self, api):
        response = await api.post("/api/v1/products", json={**PRODUCT, "price": -1})

        assert response.status_code == 400

    async def test_a_price_sent_as_text_is_accepted(self, api):
        product = (await api.post("/api/v1/products", json={**PRODUCT, "price": "89.90"})).json()[
            "data"
        ]

        assert float(product["price"]) == 89.90

    async def test_a_price_with_too_many_decimals_is_rounded_to_cents(self, api):
        product = (
            await api.post("/api/v1/products", json={**PRODUCT, "price": 10.123456})
        ).json()["data"]

        assert float(product["price"]) == 10.12

    async def test_a_rating_above_five_is_refused(self, api):
        assert (await api.post("/api/v1/products", json={**PRODUCT, "rating": 9})).status_code == 400

    async def test_an_empty_body_lists_every_missing_field(self, api):
        response = await api.post("/api/v1/products", json={})

        assert response.status_code == 400
        fields = {detail["field"] for detail in response.json()["error"]["details"]}
        assert {"title", "department", "category", "price"} <= fields

    async def test_malformed_json_is_a_400_not_a_crash(self, api):
        response = await api.post(
            "/api/v1/products",
            content="{not json",
            headers={"Content-Type": "application/json"},
        )

        assert response.status_code == 400
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"

    async def test_an_empty_patch_is_refused(self, api):
        assert (await api.patch("/api/v1/products/301671", json={})).status_code == 400

    async def test_the_same_sku_twice_in_one_payload_is_refused(self, api):
        response = await api.post(
            "/api/v1/products",
            json={**PRODUCT, "variants": [{"sku": "dup"}, {"sku": "dup"}]},
        )

        assert response.status_code == 400
        assert "repeats variant sku" in str(response.json()["error"]["details"])

    async def test_a_sku_owned_by_another_product_is_refused(self, api):
        response = await api.post(
            "/api/v1/products", json={**PRODUCT, "variants": [{"sku": "sku2441"}]}
        )

        assert response.status_code == 409
        assert "301671" in response.json()["error"]["message"]

    async def test_a_product_may_keep_its_own_skus_when_edited(self, api):
        """Editing a product must not report its own sku as a duplicate."""
        response = await api.put(
            "/api/v1/products/301671",
            json={**PRODUCT, "variants": [{"sku": "sku2441"}]},
        )

        assert response.status_code == 200

    async def test_unknown_query_parameters_are_ignored(self, api):
        response = await api.get("/api/v1/products?colour=blue&utm_source=instagram")

        assert response.status_code == 200
        assert response.json()["pagination"]["total"] == 12

    async def test_an_unknown_route_returns_the_shared_error_shape(self, api):
        response = await api.get("/api/v1/nope")

        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"
        assert "requestId" in response.json()


class TestStablePaging:
    async def test_paging_shows_every_product_exactly_once(self, api):
        """All seeded products share one lastUpdated value. Without a tie
        breaker in the sort, page 2 can repeat rows from page 1 and skip
        others, so a shopper never sees part of the catalog."""
        seen = []
        for page in range(1, 5):
            body = (await api.get(f"/api/v1/products?page={page}&limit=3")).json()
            seen.extend(item["_id"] for item in body["data"])

        assert len(seen) == 12
        assert len(set(seen)) == 12

    async def test_paging_is_stable_for_every_sort_option(self, api):
        for sort in ["price", "-price", "rating", "title", "-lastUpdated"]:
            seen = []
            for page in range(1, 4):
                body = (await api.get(f"/api/v1/products?page={page}&limit=4&sort={sort}")).json()
                seen.extend(item["_id"] for item in body["data"])
            assert len(set(seen)) == 12, f"paging is unstable for sort={sort}"
