from contextlib import asynccontextmanager
import logging

import httpx
import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from prometheus_fastapi_instrumentator import Instrumentator
from sqlalchemy import text

from db.config import Base, engine
from routers import auth_router, user_router
from settings import settings

logger = logging.getLogger(__name__)


async def register_with_consul() -> bool:
    """Register this instance with the local Consul agent."""
    if not settings.consul_enabled:
        return False

    registration = {
        "ID": settings.consul_service_id,
        "Name": settings.consul_service_name,
        "Address": settings.consul_service_address,
        "Port": settings.service_port,
        "Tags": ["user", "profile", "http"],
        "Check": {
            "HTTP": f"http://{settings.consul_service_address}:{settings.service_port}/ready",
            "Interval": "10s",
            "Timeout": "2s",
            "DeregisterCriticalServiceAfter": "1m",
        },
    }
    async with httpx.AsyncClient(timeout=3.0) as client:
        response = await client.put(
            f"{settings.consul_url.rstrip('/')}/v1/agent/service/register",
            json=registration,
        )
        response.raise_for_status()
    logger.info("Registered %s with Consul", settings.consul_service_id)
    return True


async def deregister_from_consul() -> None:
    if not settings.consul_enabled:
        return
    async with httpx.AsyncClient(timeout=3.0) as client:
        response = await client.put(
            f"{settings.consul_url.rstrip('/')}/v1/agent/service/deregister/{settings.consul_service_id}"
        )
        response.raise_for_status()


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Create missing tables without removing existing user data."""
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    registered = False
    try:
        registered = await register_with_consul()
        yield
    finally:
        if registered:
            try:
                await deregister_from_consul()
            except httpx.HTTPError:
                logger.exception("Could not deregister user-profile from Consul")
        await engine.dispose()


app = FastAPI(
    title="User Profile Service",
    version="1.0.0",
    description="Registration, authentication, and user-profile APIs for the e-commerce platform.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(user_router.router)
if settings.metrics_enabled:
    Instrumentator().instrument(app).expose(app, endpoint="/metrics", include_in_schema=False)


@app.get("/health", tags=["System"])
async def health_check():
    """Return service availability for local checks and container orchestration."""
    return {"status": "ok", "service": "user-profile"}


@app.get("/ready", tags=["System"])
async def readiness_check():
    """Report readiness only when the configured database accepts a query."""
    try:
        async with engine.connect() as connection:
            await connection.execute(text("SELECT 1"))
    except Exception as error:
        logger.warning("User Profile Service is not ready: database check failed (%s)", type(error).__name__)
        from fastapi import HTTPException, status

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="User Profile Service is not ready.",
        ) from error
    return {"status": "ok", "service": "user-profile"}


if __name__ == "__main__":
    uvicorn.run("app:app", host="0.0.0.0", port=9090, reload=True)
