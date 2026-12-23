"""Creating the tables (and loading the demo catalog) at start-up.

If PostgreSQL is not reachable yet, the service still starts: /ready answers
503 and this keeps trying in the background. Once the database answers, the
tables are created, the demo data is loaded if asked for, and /ready turns 200.
Before this, a missing database made the whole app exit at start-up.
"""

from __future__ import annotations

import asyncio
import logging

from app.db.config import Base, engine
from app.settings import settings

log = logging.getLogger("product-service")


class DatabaseSetup:
    def __init__(self):
        # True while start-up is still waiting for PostgreSQL. /ready stays 503
        # until then, even if the database starts answering in between.
        self.pending = False
        self._task: asyncio.Task | None = None

    async def prepare(self) -> None:
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)

        if settings.seed_on_start:
            from app.data.seed import seed

            result = await seed()
            log.info(
                "seeded the demo catalog",
                extra={"fields": {"products": result["products"], "deals": result["deals"]}},
            )

    async def start(self) -> None:
        """Tries once now; if the database is not there, keeps trying in the background."""
        try:
            await self.prepare()
        except Exception as error:  # noqa: BLE001
            log.warning(
                "PostgreSQL not reachable at start-up, trying in the background",
                extra={"fields": {"error": str(error)}},
            )
            self.pending = True
            self._task = asyncio.create_task(self._retry())

    async def _retry(self) -> None:
        delay = 1
        while True:
            await asyncio.sleep(delay)
            try:
                await self.prepare()
            except asyncio.CancelledError:
                raise
            except Exception as error:  # noqa: BLE001
                delay = min(delay * 2, 30)
                log.warning(
                    "PostgreSQL still not reachable, trying again",
                    extra={"fields": {"error": str(error), "retryInSeconds": delay}},
                )
                continue
            self.pending = False
            log.info("database ready")
            return

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):
                pass


database_setup = DatabaseSetup()
