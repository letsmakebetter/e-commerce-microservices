"""Starting without PostgreSQL.

The service must not exit when the database is not reachable yet: /ready
answers 503 and the tables are created once the database answers. The CI
Docker job and the Docker health check rely on this.
"""

import asyncio

from app.db import startup as startup_module
from app.db.startup import DatabaseSetup


async def test_start_does_not_raise_when_the_database_is_down(monkeypatch):
    attempts = 0
    ready = asyncio.Event()
    real_sleep = asyncio.sleep

    async def prepare_fails_twice(self):
        nonlocal attempts
        attempts += 1
        if attempts <= 2:
            raise ConnectionRefusedError("connection refused")
        ready.set()

    async def no_wait(_seconds):
        await real_sleep(0)

    monkeypatch.setattr(DatabaseSetup, "prepare", prepare_fails_twice)
    monkeypatch.setattr(startup_module.asyncio, "sleep", no_wait)

    setup = DatabaseSetup()
    await setup.start()  # must not raise
    assert setup.pending is True

    await asyncio.wait_for(ready.wait(), timeout=2)
    await real_sleep(0)
    assert setup.pending is False
    assert attempts == 3
    await setup.stop()


async def test_start_is_done_at_once_when_the_database_is_up(monkeypatch):
    async def prepare_ok(self):
        return None

    monkeypatch.setattr(DatabaseSetup, "prepare", prepare_ok)

    setup = DatabaseSetup()
    await setup.start()

    assert setup.pending is False


async def test_ready_is_503_while_start_up_waits_for_the_database(api):
    startup_module.database_setup.pending = True
    try:
        response = await api.get("/ready")
    finally:
        startup_module.database_setup.pending = False

    assert response.status_code == 503
    assert response.json() == {"ready": False}
