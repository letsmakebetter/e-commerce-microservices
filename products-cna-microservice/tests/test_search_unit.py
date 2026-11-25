"""Unit tests for the Elasticsearch request bodies and the index mapping."""

from decimal import Decimal

from app.search.index import INDEX_SETTINGS, to_document
from app.search.query import (
    build_aggregations,
    build_search_body,
    build_sort,
    build_suggest_body,
    map_search_response,
    map_suggest_response,
)


class _Variant:
    def __init__(self, sku):
        self.sku = sku


class _Product:
    id = "501201"
    title = "UltraBook 14 Laptop"
    short_description = "14 inch ultrabook"
    description = "A 14 inch laptop."
    department = "Electronics"
    category = "Electronics/Computers/Laptops"
    brand = "Lumen"
    price = Decimal("1249.00")
    currency = "USD"
    rating = Decimal("4.3")
    stock = 18
    thumbnail = "thumb.webp"
    image = ""
    variants = [_Variant("sku7110"), _Variant("sku7111")]
    last_updated = None


class TestSearchBody:
    def test_without_a_term_everything_matches(self):
        body = build_search_body()
        assert body["query"]["bool"]["must"] == [{"match_all": {}}]
        assert body["query"]["bool"]["filter"] == []

    def test_the_term_searches_weighted_fields_with_typo_tolerance(self):
        match = build_search_body(q="laptop")["query"]["bool"]["must"][0]["multi_match"]

        assert match["query"] == "laptop"
        assert match["fuzziness"] == "AUTO"
        assert "title^4" in match["fields"]
        assert "brand^3" in match["fields"]

    def test_paging_is_passed_through(self):
        body = build_search_body(offset=40, limit=10)
        assert (body["from"], body["size"], body["track_total_hits"]) == (40, 10, True)

    def test_category_uses_a_prefix_so_sub_categories_match(self):
        body = build_search_body(category="Electronics")
        assert {"prefix": {"category": "Electronics"}} in body["query"]["bool"]["filter"]

    def test_department_and_brand_are_exact_terms(self):
        filters = build_search_body(department="Mobiles", brand="Nova")["query"]["bool"]["filter"]
        assert {"term": {"department": "Mobiles"}} in filters
        assert {"term": {"brand": "Nova"}} in filters

    def test_price_range_closed_and_open_ended(self):
        both = build_search_body(min_price=Decimal("10"), max_price=Decimal("100"))
        assert {"range": {"price": {"gte": 10.0, "lte": 100.0}}} in both["query"]["bool"]["filter"]

        lower_only = build_search_body(min_price=Decimal("10"))
        assert {"range": {"price": {"gte": 10.0}}} in lower_only["query"]["bool"]["filter"]

    def test_rating_and_stock_filters(self):
        assert {"range": {"rating": {"gte": 4.0}}} in build_search_body(
            min_rating=Decimal("4")
        )["query"]["bool"]["filter"]
        assert {"range": {"stock": {"gt": 0}}} in build_search_body(in_stock=True)["query"][
            "bool"
        ]["filter"]
        assert {"range": {"stock": {"lte": 0}}} in build_search_body(in_stock=False)["query"][
            "bool"
        ]["filter"]

    def test_filters_combine(self):
        body = build_search_body(q="phone", department="Mobiles", min_price=Decimal("500"), in_stock=True)
        assert len(body["query"]["bool"]["filter"]) == 3

    def test_facets_are_always_requested(self):
        assert build_search_body()["aggs"] == build_aggregations()


class TestSearchSort:
    def test_relevance_is_the_default(self):
        assert build_sort(None) == [
            {"_score": "desc"},
            {"lastUpdated": "desc"},
            {"productId": "asc"},
        ]

    def test_minus_sign_sorts_descending(self):
        assert build_sort("-price") == [{"price": "desc"}, {"productId": "asc"}]

    def test_title_sorts_on_the_keyword_field(self):
        # A text field is analysed and cannot be sorted on directly.
        assert build_sort("title") == [{"title.keyword": "asc"}, {"productId": "asc"}]

    def test_product_id_is_always_the_last_tie_breaker(self):
        for sort in ["relevance", "price", "-price", "rating", "title"]:
            assert list(build_sort(sort)[-1]) == ["productId"]


class TestSuggestBody:
    def test_it_uses_the_completion_field(self):
        body = build_suggest_body("lap", 5)["suggest"]["titleSuggest"]

        assert body["prefix"] == "lap"
        assert body["completion"] == {
            "field": "title.suggest",
            "size": 5,
            "skip_duplicates": True,
        }


class TestResponseMapping:
    def test_hits_are_flattened_and_keep_their_score(self):
        response = {
            "hits": {
                "total": {"value": 1},
                "hits": [{"_id": "x", "_score": 7.5, "_source": {"title": "T"}}],
            }
        }
        result = map_search_response(response)

        assert result["total"] == 1
        assert result["items"] == [{"title": "T", "_id": "x", "score": 7.5}]

    def test_an_empty_response_is_not_an_error(self):
        result = map_search_response({"hits": {"total": {"value": 0}, "hits": []}})
        assert (result["total"], result["items"], result["facets"]) == (0, [], None)

    def test_the_older_numeric_total_shape_is_understood(self):
        assert map_search_response({"hits": {"total": 7, "hits": []}})["total"] == 7

    def test_aggregations_become_facets(self):
        result = map_search_response(
            {
                "hits": {"total": {"value": 0}, "hits": []},
                "aggregations": {
                    "brands": {"buckets": [{"key": "Lumen", "doc_count": 3}]},
                    "priceStats": {"min": 1.0, "max": 9.0, "avg": 5.0},
                },
            }
        )

        assert result["facets"]["brands"] == [{"value": "Lumen", "count": 3}]
        assert result["facets"]["price"] == {"min": 1.0, "max": 9.0, "average": 5.0}

    def test_suggestions_are_extracted(self):
        response = {
            "suggest": {
                "titleSuggest": [
                    {"options": [{"text": "UltraBook 14 Laptop", "_source": {"productId": "501201"}}]}
                ]
            }
        }
        assert map_suggest_response(response) == [
            {"text": "UltraBook 14 Laptop", "productId": "501201"}
        ]

    def test_no_suggestions_is_an_empty_list(self):
        assert map_suggest_response({}) == []
        assert map_suggest_response({"suggest": {"titleSuggest": [{"options": []}]}}) == []


class TestIndexMapping:
    def test_title_has_a_completion_field_for_suggestions(self):
        title = INDEX_SETTINGS["mappings"]["properties"]["title"]
        assert title["fields"]["suggest"]["type"] == "completion"

    def test_filterable_fields_are_keywords_so_facets_stay_exact(self):
        properties = INDEX_SETTINGS["mappings"]["properties"]
        for field in ["department", "category", "brand"]:
            assert properties[field]["type"] == "keyword"

    def test_a_product_becomes_a_flat_document(self):
        document = to_document(_Product())

        assert document["productId"] == "501201"
        assert document["brand"] == "Lumen"
        assert document["price"] == 1249.0
        assert isinstance(document["price"], float)

    def test_the_category_path_is_flattened_for_matching(self):
        assert to_document(_Product())["categoryPath"] == "Electronics Computers Laptops"

    def test_every_variant_sku_is_indexed(self):
        assert to_document(_Product())["skus"] == ["sku7110", "sku7111"]
