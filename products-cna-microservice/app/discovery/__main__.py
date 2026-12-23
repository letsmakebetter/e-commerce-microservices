"""Ask Consul where a service is, from the command line.

    python -m app.discovery product-service

Inside the compose network:

    docker compose -f infra/docker/docker-compose.products.yml exec products \
        python -m app.discovery product-service
"""

from __future__ import annotations

import asyncio
import sys

from app.discovery.consul import ConsulRegistry
from app.settings import settings


async def main(name: str) -> int:
    if not settings.consul_url:
        print("CONSUL_URL is not set", file=sys.stderr)
        return 2
    urls = await ConsulRegistry(settings.consul_url).instances(name)
    if not urls:
        print(f"no healthy instance of {name}", file=sys.stderr)
        return 1
    for url in urls:
        print(url)
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "product-service")))
