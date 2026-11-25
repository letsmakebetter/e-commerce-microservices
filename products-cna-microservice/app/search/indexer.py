"""Keeps the Elasticsearch index in step with the PostgreSQL catalog."""

from __future__ import annotations

from app.core.errors import ApiError
from app.repositories.product_repository import ProductRepository
from app.search.client import get_client
from app.search.index import INDEX_SETTINGS, to_document
from app.settings import settings


async def ensure_index() -> dict:
    client = get_client()
    if await client.indices.exists(index=settings.elastic_index):
        return {"created": False, "index": settings.elastic_index}
    await client.indices.create(index=settings.elastic_index, **INDEX_SETTINGS)
    return {"created": True, "index": settings.elastic_index}


async def delete_index() -> dict:
    client = get_client()
    if not await client.indices.exists(index=settings.elastic_index):
        return {"deleted": False}
    await client.indices.delete(index=settings.elastic_index)
    return {"deleted": True}


async def index_product(product) -> dict:
    document = to_document(product)
    await get_client().index(
        index=settings.elastic_index,
        id=document["productId"],
        document=document,
        refresh="wait_for",
    )
    return document


async def remove_product(product_id: str) -> bool:
    try:
        await get_client().delete(
            index=settings.elastic_index, id=product_id, refresh="wait_for"
        )
        return True
    except Exception as error:  # noqa: BLE001 - the driver raises NotFoundError
        if getattr(error, "status_code", None) == 404 or getattr(error, "meta", None) and getattr(
            error.meta, "status", None
        ) == 404:
            return False
        raise


async def bulk_index(products) -> dict:
    if not products:
        return {"indexed": 0, "errors": []}

    operations: list[dict] = []
    for product in products:
        document = to_document(product)
        operations.append({"index": {"_index": settings.elastic_index, "_id": document["productId"]}})
        operations.append(document)

    response = await get_client().bulk(operations=operations, refresh=False)
    errors = [
        {"id": item["index"]["_id"], "reason": item["index"]["error"].get("reason")}
        for item in response.get("items", [])
        if item.get("index", {}).get("error")
    ]
    return {"indexed": len(products) - len(errors), "errors": errors}


async def reindex_all(repository: ProductRepository, *, recreate: bool = False) -> dict:
    """Rebuilds the index from PostgreSQL, which stays the source of truth."""
    try:
        if recreate:
            await delete_index()
        await ensure_index()

        indexed = 0
        errors: list[dict] = []
        async for batch in repository.iterate_all():
            result = await bulk_index(batch)
            indexed += result["indexed"]
            errors.extend(result["errors"])

        await get_client().indices.refresh(index=settings.elastic_index)
        return {"index": settings.elastic_index, "indexed": indexed, "errors": errors}
    except ApiError:
        raise
    except Exception as error:  # noqa: BLE001
        raise ApiError.service_unavailable(
            f"Elasticsearch is unavailable: {error}"
        ) from error
