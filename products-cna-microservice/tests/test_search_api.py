"""API tests for the search endpoints, against the Elasticsearch stub."""

from tests.fake_elasticsearch import elastic_error, search_hits

LAPTOP = {
    "productId": "501201",
    "title": "UltraBook 14 Laptop",
    "department": "Electronics",
    "category": "Electronics/Computers/Laptops",
    "brand": "Lumen",
    "price": 1249.0,
    "rating": 4.3,
    "stock": 18,
}


class TestSearch:
    async def test_results_facets_and_pagination(self, api, fake_search):
        fake_search.search_response = search_hits(LAPTOP)

        body = (await api.get("/api/v1/search?q=laptop")).json()

        assert [hit["title"] for hit in body["data"]] == ["UltraBook 14 Laptop"]
        assert body["facets"]["brands"] == [{"value": "Lumen", "count": 1}]
        assert body["pagination"]["total"] == 1
        assert body["query"] == {"q": "laptop", "sort": "relevance"}

    async def test_the_filters_reach_elasticsearch(self, api, fake_search):
        await api.get(
            "/api/v1/search?q=phone&department=Mobiles&brand=Nova"
            "&minPrice=100&maxPrice=800&inStock=true"
        )

        sent = fake_search.searches[0]
        filters = sent["query"]["bool"]["filter"]
        assert sent["index"] == "products"
        assert {"term": {"department": "Mobiles"}} in filters
        assert {"term": {"brand": "Nova"}} in filters
        assert {"range": {"price": {"gte": 100.0, "lte": 800.0}}} in filters
        assert {"range": {"stock": {"gt": 0}}} in filters

    async def test_page_and_limit_become_from_and_size(self, api, fake_search):
        await api.get("/api/v1/search?page=3&limit=10")

        assert fake_search.searches[0]["from"] == 20
        assert fake_search.searches[0]["size"] == 10

    async def test_a_huge_limit_is_capped(self, api, fake_search):
        await api.get("/api/v1/search?limit=100000")

        assert fake_search.searches[0]["size"] == 100

    async def test_searching_without_a_term_is_allowed(self, api, fake_search):
        body = (await api.get("/api/v1/search")).json()

        assert fake_search.searches[0]["query"]["bool"]["must"] == [{"match_all": {}}]
        assert body["query"]["q"] is None

    async def test_no_matches_is_an_empty_page_not_an_error(self, api, fake_search):
        response = await api.get("/api/v1/search?q=zzzzzz")

        assert response.status_code == 200
        assert response.json()["data"] == []
        assert response.json()["pagination"]["total"] == 0

    async def test_an_unsupported_sort_is_refused(self, api, fake_search):
        response = await api.get("/api/v1/search?sort=colour")

        assert response.status_code == 400
        assert response.json()["error"]["details"][0]["field"] == "sort"

    async def test_an_inverted_price_range_is_refused(self, api, fake_search):
        response = await api.get("/api/v1/search?minPrice=500&maxPrice=10")

        assert response.status_code == 400
        assert "minPrice" in str(response.json()["error"]["details"])

    async def test_a_missing_index_explains_the_fix(self, api, fake_search):
        fake_search.search_error = elastic_error("index_not_found_exception", 404)

        response = await api.get("/api/v1/search?q=laptop")

        assert response.status_code == 503
        assert "reindex" in response.json()["error"]["message"]

    async def test_elasticsearch_being_down_is_a_503_not_a_500(self, api, fake_search):
        fake_search.search_error = ConnectionError("connection refused")

        response = await api.get("/api/v1/search?q=laptop")

        assert response.status_code == 503
        assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
        assert response.json()["requestId"]


class TestSuggest:
    async def test_suggestions_are_returned(self, api, fake_search):
        fake_search.search_response = {
            "suggest": {
                "titleSuggest": [
                    {"options": [{"text": "UltraBook 14 Laptop", "_source": {"productId": "501201"}}]}
                ]
            }
        }

        body = (await api.get("/api/v1/search/suggest?q=ult")).json()

        assert body["data"] == [{"text": "UltraBook 14 Laptop", "productId": "501201"}]

    async def test_q_is_required(self, api, fake_search):
        assert (await api.get("/api/v1/search/suggest")).status_code == 400

    async def test_the_number_of_suggestions_is_capped(self, api, fake_search):
        assert (await api.get("/api/v1/search/suggest?q=ult&limit=100")).status_code == 400


class TestIndexMaintenance:
    async def test_reindex_sends_the_whole_catalog(self, api, fake_search):
        body = (await api.post("/api/v1/index/reindex")).json()

        assert body["data"]["indexed"] == 12
        assert body["data"]["errors"] == []
        indexed_ids = {document["productId"] for document in fake_search.bulk_documents}
        assert len(indexed_ids) == 12, "every product must be indexed exactly once"

    async def test_reindex_can_recreate_the_index(self, api, fake_search):
        await api.post("/api/v1/index/reindex?recreate=true")

        operations = [call[0] for call in fake_search.calls]
        assert "indices.delete" in operations
        assert "indices.create" in operations

    async def test_reindex_creates_a_missing_index(self, api, fake_search):
        fake_search.index_exists = False

        await api.post("/api/v1/index/reindex")

        assert "indices.create" in [call[0] for call in fake_search.calls]

    async def test_indexed_documents_carry_the_searchable_fields(self, api, fake_search):
        await api.post("/api/v1/index/reindex")

        laptop = next(
            document
            for document in fake_search.bulk_documents
            if document["productId"] == "501201"
        )
        assert laptop["title"] == "UltraBook 14 Laptop"
        assert laptop["brand"] == "Lumen"
        assert laptop["skus"] == ["sku7110"]
        assert laptop["categoryPath"] == "Electronics Computers Laptops"

    async def test_a_single_product_can_be_indexed(self, api, fake_search):
        body = (await api.put("/api/v1/index/products/501201")).json()

        assert body["data"]["productId"] == "501201"
        assert ("index", "products", {"id": "501201", "document": body["data"]}) in [
            (name, index, payload) for name, index, payload in fake_search.calls
        ]

    async def test_indexing_a_missing_product_is_a_404(self, api, fake_search):
        assert (await api.put("/api/v1/index/products/nope")).status_code == 404

    async def test_a_product_can_be_removed_from_the_index(self, api, fake_search):
        assert (await api.delete("/api/v1/index/products/501201")).status_code == 204

    async def test_removing_a_document_that_is_not_indexed_is_a_404(self, api, fake_search):
        fake_search.delete_error = elastic_error("not found", 404)

        assert (await api.delete("/api/v1/index/products/nope")).status_code == 404

    async def test_reindex_reports_elasticsearch_being_down(self, api, fake_search):
        fake_search.pingable = False
        fake_search.search_error = None

        class _Broken:
            async def exists(self, index):
                raise ConnectionError("connection refused")

        fake_search.indices = _Broken()

        response = await api.post("/api/v1/index/reindex")

        assert response.status_code == 503
        assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
