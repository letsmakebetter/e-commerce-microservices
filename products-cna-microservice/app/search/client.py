"""Elasticsearch connection used by the search endpoints."""

from __future__ import annotations

from elasticsearch import AsyncElasticsearch

from app.settings import settings

_client: AsyncElasticsearch | None = None


def get_client() -> AsyncElasticsearch:
    global _client
    if _client is None:
        kwargs: dict = {
            "hosts": [settings.elastic_url],
            "request_timeout": settings.elastic_timeout_seconds,
            # Without a low retry count the driver keeps trying a dead node for
            # longer than the Docker health check timeout.
            "max_retries": settings.elastic_max_retries,
            "retry_on_timeout": False,
        }
        if settings.elastic_api_key:
            kwargs["api_key"] = settings.elastic_api_key
        elif settings.elastic_username:
            kwargs["basic_auth"] = (settings.elastic_username, settings.elastic_password or "")
        _client = AsyncElasticsearch(**kwargs)
    return _client


def set_client(client) -> None:
    """Used by the tests to inject a stub."""
    global _client
    _client = client


async def ping() -> bool:
    """Short, cheap probe so /health answers quickly even when the cluster is down."""
    try:
        return bool(
            await get_client()
            .options(
                request_timeout=settings.elastic_ping_timeout_seconds,
                max_retries=0,
            )
            .ping()
        )
    except Exception:
        return False


async def close() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None
