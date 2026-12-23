"""The real Elasticsearch client, not the stub.

Every other test replaces Elasticsearch with a stub, so none of them ever
builds the real client. That hid a missing dependency: the async client needs
aiohttp, and without it every search answered 500 inside Docker.
"""

from app.search import client as search_client


async def test_the_real_async_client_can_be_created():
    search_client.set_client(None)
    try:
        real = search_client.get_client()
        assert type(real).__name__ == "AsyncElasticsearch"
    finally:
        await search_client.close()
