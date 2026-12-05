from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_session
from app.core.ratelimit import RateLimiter, rate_limit
from app.models.campus import Campus
from app.services.publish import latest_snapshot
from app.services.search import search

router = APIRouter(prefix="/public", tags=["public"])

map_limiter = RateLimiter(120, 60)
search_limiter = RateLimiter(60, 60)

CACHE_CONTROL = "public, max-age=60, must-revalidate"


async def public_campus(session: AsyncSession, slug: str | None) -> Campus:
    if slug:
        stmt = select(Campus).where(Campus.slug == slug, Campus.is_active.is_(True))
    else:
        stmt = select(Campus).where(Campus.is_default.is_(True), Campus.is_active.is_(True))
    campus = (await session.execute(stmt)).scalar_one_or_none()
    if campus is None:
        raise HTTPException(status_code=404, detail="Campus not found")
    return campus


@router.get("/campuses")
async def list_campuses(session: AsyncSession = Depends(get_session)):
    rows = await session.execute(
        select(Campus.slug, Campus.name, Campus.is_default)
        .where(Campus.is_active.is_(True))
        .order_by(Campus.name)
    )
    return [{"slug": slug, "name": name, "default": default} for slug, name, default in rows.all()]


@router.get("/map", dependencies=[Depends(rate_limit(map_limiter))])
async def public_map(
    request: Request,
    campus: str | None = None,
    session: AsyncSession = Depends(get_session),
):
    target = await public_campus(session, campus)
    snapshot = await latest_snapshot(session, target.id)
    if snapshot is None:
        raise HTTPException(status_code=404, detail="This campus map has not been published yet")
    _, etag, payload = snapshot
    headers = {"ETag": f'"{etag}"', "Cache-Control": CACHE_CONTROL}
    if request.headers.get("if-none-match") == f'"{etag}"':
        return Response(status_code=304, headers=headers)
    return Response(content=payload, media_type="application/json", headers=headers)


@router.get("/search", dependencies=[Depends(rate_limit(search_limiter))])
async def public_search(
    q: str = Query(..., min_length=1, max_length=100),
    campus: str | None = None,
    limit: int = Query(8, ge=1, le=20),
    session: AsyncSession = Depends(get_session),
):
    target = await public_campus(session, campus)
    return await search(session, target.id, q, limit)