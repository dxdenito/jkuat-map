import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.db import engine, get_session
from app.core.middleware import RequestContextMiddleware
from app.services.maintenance import run_maintenance
from app.services.outbox import run_worker


@asynccontextmanager
async def lifespan(app: FastAPI):
    stop = asyncio.Event()
    tasks = [
        asyncio.create_task(run_worker(stop)),
        asyncio.create_task(run_maintenance(stop)),
    ]
    yield
    stop.set()
    await asyncio.gather(*tasks, return_exceptions=True)
    await engine.dispose()


app = FastAPI(title="JKUAT Campus Map API", lifespan=lifespan)

app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID"],
)
app.add_middleware(RequestContextMiddleware)

app.include_router(api_router, prefix="/api/v1")


@app.get("/health")
async def health(session: AsyncSession = Depends(get_session)):
    result = await session.execute(text("SELECT PostGIS_Version()"))
    return {"status": "ok", "postgis": result.scalar_one()}