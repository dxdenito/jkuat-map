from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.db import get_session
from app.core.ratelimit import RateLimiter, rate_limit
from app.models.campus import Campus
from app.routing.engine import RouteError, find_route
from app.services.publish import latest_snapshot
from app.services.routing import get_graph
from app.services.search import search

router = APIRouter(prefix="/public", tags=["public"])

map_limiter = RateLimiter(120, 60)
search_limiter = RateLimiter(60, 60)
route_limiter = RateLimiter(60, 60)

CACHE_CONTROL = "public, max-age=60, must-revalidate"

ROUTE_STATUS = {
    "unknown_destination": 404,
    "unknown_start": 404,
    "no_route": 404,
    "off_network": 422,
    "missing_start": 422,
}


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


@router.get("/route", dependencies=[Depends(rate_limit(route_limiter))])
async def public_route(
    to_node: int,
    from_node: int | None = None,
    from_x: float | None = Query(None, allow_inf_nan=False),
    from_y: float | None = Query(None, allow_inf_nan=False),
    destination: str | None = Query(None, max_length=120),
    campus: str | None = None,
    session: AsyncSession = Depends(get_session),
):
    has_point = from_x is not None and from_y is not None
    if (from_x is None) != (from_y is None):
        raise HTTPException(status_code=422, detail="Provide both from_x and from_y")
    if from_node is None and not has_point:
        raise HTTPException(status_code=422, detail="A starting point is required")
    if from_node is not None and has_point:
        raise HTTPException(status_code=422, detail="Provide either from_node or from_x and from_y")

    target = await public_campus(session, campus)
    graph = await get_graph(session, target.id)
    if graph is None:
        raise HTTPException(status_code=404, detail="This campus map has not been published yet")

    try:
        return await run_in_threadpool(
            find_route,
            graph,
            to_node,
            from_node,
            (from_x, from_y) if has_point else None,
            destination_name=destination.strip() if destination else None,
        )
    except RouteError as error:
        raise HTTPException(
            status_code=ROUTE_STATUS.get(error.code, 400),
            detail=error.message,
            headers={"X-Route-Error": error.code},
        )