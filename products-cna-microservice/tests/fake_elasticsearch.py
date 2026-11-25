"""A stand-in for Elasticsearch.

Elasticsearch is a separate server, so the test suite does not require one. The
stub records every call, which lets the tests assert on the exact query body
the service builds, and returns responses shaped like the real ones.
"""

from __future__ import annotations


class FakeIndices:
    def __init__(self, parent: "FakeElasticsearch"):
        self.parent = parent

    async def exists(self, index: str) -> bool:
        return self.parent.index_exists

    async def create(self, index: str, **body):
        self.parent.calls.append(("indices.create", index, body))
        self.parent.index_exists = True
        return {"acknowledged": True}

    async def delete(self, index: str):
        self.parent.calls.append(("indices.delete", index, {}))
        self.parent.index_exists = False
        return {"acknowledged": True}

    async def refresh(self, index: str):
        self.parent.calls.append(("indices.refresh", index, {}))
        return {"_shards": {}}


class FakeElasticsearch:
    def __init__(self):
        self.calls: list[tuple] = []
        self.searches: list[dict] = []
        self.bulk_documents: list[dict] = []
        self.index_exists = True
        self.pingable = True
        self.search_response: dict | None = None
        self.search_error: Exception | None = None
        self.delete_error: Exception | None = None
        self.indices = FakeIndices(self)

    def options(self, **_kwargs):
        return self

    async def ping(self) -> bool:
        if not self.pingable:
            raise ConnectionError("connection refused")
        return True

    async def search(self, index: str, **body):
        self.searches.append({"index": index, **body})
        if self.search_error:
            raise self.search_error
        return self.search_response or {"hits": {"total": {"value": 0}, "hits": []}}

    async def index(self, index: str, id: str, document: dict, **_kwargs):
        self.calls.append(("index", index, {"id": id, "document": document}))
        return {"result": "created"}

    async def delete(self, index: str, id: str, **_kwargs):
        if self.delete_error:
            raise self.delete_error
        self.calls.append(("delete", index, {"id": id}))
        return {"result": "deleted"}

    async def bulk(self, operations: list, **_kwargs):
        self.calls.append(("bulk", None, {"count": len(operations) // 2}))
        self.bulk_documents.extend(operations[1::2])
        return {"errors": False, "items": []}

    async def close(self):
        return None


def elastic_error(message: str, status_code: int) -> Exception:
    error = Exception(message)
    error.status_code = status_code
    return error


def search_hits(*sources: dict, total: int | None = None) -> dict:
    return {
        "hits": {
            "total": {"value": total if total is not None else len(sources)},
            "hits": [
                {"_id": source["productId"], "_score": 10 - position, "_source": source}
                for position, source in enumerate(sources)
            ],
        },
        "aggregations": {
            "departments": {"buckets": [{"key": "Electronics", "doc_count": 2}]},
            "categories": {"buckets": [{"key": "Electronics/Computers/Laptops", "doc_count": 1}]},
            "brands": {"buckets": [{"key": "Lumen", "doc_count": 1}]},
            "priceStats": {"min": 12.99, "max": 1249.0, "avg": 300.5},
        },
    }
