"""Builds the Elasticsearch request bodies. Pure functions, unit tested."""

from __future__ import annotations

from decimal import Decimal


def build_search_body(
    *,
    q: str | None = None,
    category: str | None = None,
    department: str | None = None,
    brand: str | None = None,
    min_price: Decimal | None = None,
    max_price: Decimal | None = None,
    min_rating: Decimal | None = None,
    in_stock: bool | None = None,
    sort: str | None = None,
    offset: int = 0,
    limit: int = 20,
) -> dict:
    must: list[dict] = []
    filters: list[dict] = []

    if q:
        must.append(
            {
                "multi_match": {
                    "query": q,
                    "fields": [
                        "title^4",
                        "shortDescription^2",
                        "description",
                        "categoryPath^2",
                        "brand^3",
                    ],
                    "fuzziness": "AUTO",
                    "operator": "or",
                }
            }
        )
    else:
        must.append({"match_all": {}})

    if category:
        # The category keyword holds the full path, so a sub-category search
        # needs a prefix rather than an exact term.
        filters.append({"prefix": {"category": category}})
    if department:
        filters.append({"term": {"department": department}})
    if brand:
        filters.append({"term": {"brand": brand}})
    if min_price is not None or max_price is not None:
        price_range: dict = {}
        if min_price is not None:
            price_range["gte"] = float(min_price)
        if max_price is not None:
            price_range["lte"] = float(max_price)
        filters.append({"range": {"price": price_range}})
    if min_rating is not None:
        filters.append({"range": {"rating": {"gte": float(min_rating)}}})
    if in_stock is True:
        filters.append({"range": {"stock": {"gt": 0}}})
    if in_stock is False:
        filters.append({"range": {"stock": {"lte": 0}}})

    return {
        "from": offset,
        "size": limit,
        "track_total_hits": True,
        "query": {"bool": {"must": must, "filter": filters}},
        "sort": build_sort(sort),
        "aggs": build_aggregations(),
    }


def build_sort(sort: str | None) -> list[dict]:
    """`productId` is always the last tie breaker, so paging through results
    cannot repeat or skip a hit when documents share a sort value."""
    if not sort or sort == "relevance":
        return [{"_score": "desc"}, {"lastUpdated": "desc"}, {"productId": "asc"}]

    descending = sort.startswith("-")
    field = sort[1:] if descending else sort
    es_field = "title.keyword" if field == "title" else field
    return [{es_field: "desc" if descending else "asc"}, {"productId": "asc"}]


def build_aggregations() -> dict:
    """Facet counts returned next to every result page, so the UI can build
    its filter lists without a second request."""
    return {
        "departments": {"terms": {"field": "department", "size": 20}},
        "categories": {"terms": {"field": "category", "size": 30}},
        "brands": {"terms": {"field": "brand", "size": 30}},
        "priceStats": {"stats": {"field": "price"}},
    }


def build_suggest_body(prefix: str, size: int) -> dict:
    return {
        "suggest": {
            "titleSuggest": {
                "prefix": prefix,
                "completion": {"field": "title.suggest", "size": size, "skip_duplicates": True},
            }
        }
    }


def map_search_response(response: dict) -> dict:
    hits = response.get("hits") or {}
    total = hits.get("total")
    total_value = total.get("value") if isinstance(total, dict) else (total or 0)

    return {
        "total": int(total_value or 0),
        "items": [
            {**(hit.get("_source") or {}), "_id": hit.get("_id"), "score": hit.get("_score")}
            for hit in hits.get("hits", [])
        ],
        "facets": _map_aggregations(response.get("aggregations")),
    }


def _map_aggregations(aggregations) -> dict | None:
    if not aggregations:
        return None

    def buckets(name: str) -> list[dict]:
        return [
            {"value": bucket["key"], "count": bucket["doc_count"]}
            for bucket in (aggregations.get(name) or {}).get("buckets", [])
        ]

    stats = aggregations.get("priceStats") or {}
    return {
        "departments": buckets("departments"),
        "categories": buckets("categories"),
        "brands": buckets("brands"),
        "price": {
            "min": stats.get("min"),
            "max": stats.get("max"),
            "average": stats.get("avg"),
        }
        if stats
        else None,
    }


def map_suggest_response(response: dict) -> list[dict]:
    suggestions = (response.get("suggest") or {}).get("titleSuggest") or []
    if not suggestions:
        return []
    return [
        {"text": option.get("text"), "productId": (option.get("_source") or {}).get("productId")}
        for option in suggestions[0].get("options", [])
    ]
