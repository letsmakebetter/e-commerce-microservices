"""Elasticsearch-backed search, the second half of this service's job:
"Handle product search and filtering"."""

from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.errors import ApiError
from app.core.pagination import pagination_meta, resolve_page
from app.dependencies import get_product_service, get_repository
from app.repositories.product_repository import ProductRepository
from app.schemas import SearchSortOption
from app.search import indexer
from app.search.client import get_client
from app.search.query import (
    build_search_body,
    build_suggest_body,
    map_search_response,
    map_suggest_response,
)
from app.services.product_service import ProductService
from app.settings import settings

router = APIRouter(prefix="/api/v1/search", tags=["Search"])
index_router = APIRouter(prefix="/api/v1/index", tags=["Search index"])


async def _run(coroutine):
    """Turns Elasticsearch transport failures into the shared error contract."""
    try:
        return await coroutine
    except Exception as error:  # noqa: BLE001
        status_code = getattr(error, "status_code", None) or getattr(
            getattr(error, "meta", None), "status", None
        )
        if status_code == 404:
            raise ApiError.service_unavailable(
                f"Search index '{settings.elastic_index}' does not exist yet. "
                "Run POST /api/v1/index/reindex."
            ) from error
        if status_code == 400:
            raise ApiError.bad_request("Elasticsearch rejected the query", {"reason": str(error)})
        raise ApiError.service_unavailable(f"Elasticsearch is unavailable: {error}") from error


@router.get("", summary="Full text search with filters and facets")
async def search(
    q: str | None = Query(None, min_length=1, max_length=200),
    category: str | None = Query(None, min_length=1),
    department: str | None = Query(None, min_length=1),
    brand: str | None = Query(None, min_length=1),
    min_price: Decimal | None = Query(None, ge=0, alias="minPrice"),
    max_price: Decimal | None = Query(None, ge=0, alias="maxPrice"),
    min_rating: Decimal | None = Query(None, ge=0, le=5, alias="minRating"),
    in_stock: bool | None = Query(None, alias="inStock"),
    sort: SearchSortOption = Query(SearchSortOption.relevance),
    page: int = Query(1, ge=1),
    limit: int | None = Query(None, ge=1),
) -> dict:
    if min_price is not None and max_price is not None and min_price > max_price:
        raise ApiError.bad_request(
            "Request validation failed",
            [{"field": "minPrice", "message": "minPrice cannot be greater than maxPrice"}],
        )

    paging = resolve_page(page, limit)
    body = build_search_body(
        q=q,
        category=category,
        department=department,
        brand=brand,
        min_price=min_price,
        max_price=max_price,
        min_rating=min_rating,
        in_stock=in_stock,
        sort=sort.value,
        offset=paging.offset,
        limit=paging.limit,
    )

    raw = await _run(get_client().search(index=settings.elastic_index, **body))
    result = map_search_response(dict(raw))

    return {
        "data": result["items"],
        "facets": result["facets"],
        "pagination": pagination_meta(paging, result["total"]),
        "query": {"q": q, "sort": sort.value},
    }


@router.get("/suggest", summary="Type-ahead suggestions for a title prefix")
async def suggest(
    q: str = Query(min_length=1, max_length=100),
    limit: int = Query(10, ge=1, le=25),
) -> dict:
    raw = await _run(
        get_client().search(index=settings.elastic_index, **build_suggest_body(q, limit))
    )
    return {"data": map_suggest_response(dict(raw))}


@index_router.post("/reindex", summary="Rebuild the search index from PostgreSQL")
async def reindex(
    recreate: bool = Query(False),
    repository: ProductRepository = Depends(get_repository),
) -> dict:
    return {"data": await indexer.reindex_all(repository, recreate=recreate)}


@index_router.put("/products/{product_id}", summary="Index or refresh one product")
async def index_one(
    product_id: str, service: ProductService = Depends(get_product_service)
) -> dict:
    product = await service.get(product_id)
    return {"data": await _run(indexer.index_product(product))}


@index_router.delete(
    "/products/{product_id}",
    summary="Remove one product from the index",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_one(product_id: str) -> Response:
    removed = await _run(indexer.remove_product(product_id))
    return Response(status_code=204 if removed else 404)
