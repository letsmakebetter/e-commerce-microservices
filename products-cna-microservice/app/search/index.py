"""Mapping of the search index and the product-to-document conversion."""

from __future__ import annotations

INDEX_SETTINGS: dict = {
    "settings": {
        "number_of_shards": 1,
        "number_of_replicas": 0,
        "analysis": {
            "analyzer": {
                "catalog_analyzer": {
                    "type": "custom",
                    "tokenizer": "standard",
                    "filter": ["lowercase", "asciifolding", "english_stop"],
                }
            },
            "filter": {"english_stop": {"type": "stop", "stopwords": "_english_"}},
        },
    },
    "mappings": {
        "properties": {
            "productId": {"type": "keyword"},
            "title": {
                "type": "text",
                "analyzer": "catalog_analyzer",
                "fields": {
                    "keyword": {"type": "keyword", "ignore_above": 256},
                    # Powers the type-ahead endpoint with a real suggester
                    # instead of a wildcard query.
                    "suggest": {"type": "completion"},
                },
            },
            "shortDescription": {"type": "text", "analyzer": "catalog_analyzer"},
            "description": {"type": "text", "analyzer": "catalog_analyzer"},
            "department": {"type": "keyword"},
            "category": {"type": "keyword"},
            # "Electronics Computers Laptops", so a search for "computers"
            # matches the hierarchical category.
            "categoryPath": {"type": "text", "analyzer": "catalog_analyzer"},
            "brand": {"type": "keyword"},
            "price": {"type": "double"},
            "currency": {"type": "keyword"},
            "rating": {"type": "float"},
            "stock": {"type": "integer"},
            "thumbnail": {"type": "keyword", "index": False},
            "image": {"type": "keyword", "index": False},
            "skus": {"type": "keyword"},
            "lastUpdated": {"type": "date"},
        }
    },
}


def to_document(product) -> dict:
    """Flattens a catalog row into the document the index stores."""
    return {
        "productId": product.id,
        "title": product.title,
        "shortDescription": product.short_description or "",
        "description": product.description or "",
        "department": product.department,
        "category": product.category,
        "categoryPath": " ".join((product.category or "").split("/")),
        "brand": product.brand,
        "price": float(product.price or 0),
        "currency": product.currency or "USD",
        "rating": float(product.rating or 0),
        "stock": int(product.stock or 0),
        "thumbnail": product.thumbnail or "",
        "image": product.image or "",
        "skus": [variant.sku for variant in product.variants],
        "lastUpdated": product.last_updated.isoformat() if product.last_updated else None,
    }
