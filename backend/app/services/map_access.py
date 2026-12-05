from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.campus import Campus
from app.services.geo import invalid_reason, within_bounds


async def resolve_campus(session: AsyncSession, campus_id: int | None) -> Campus:
    if campus_id is None:
        stmt = select(Campus).where(Campus.is_default.is_(True), Campus.is_active.is_(True))
    else:
        stmt = select(Campus).where(Campus.id == campus_id, Campus.is_active.is_(True))
    campus = (await session.execute(stmt)).scalar_one_or_none()
    if campus is None:
        raise HTTPException(status_code=404, detail="Campus not found")
    return campus


async def check_geometry(session: AsyncSession, geojson: dict, campus: Campus) -> None:
    if not within_bounds(geojson, campus.map_width, campus.map_height):
        raise HTTPException(status_code=422, detail="Geometry lies outside the campus map area")
    reason = await invalid_reason(session, geojson)
    if reason:
        raise HTTPException(status_code=422, detail=f"Invalid geometry: {reason}")