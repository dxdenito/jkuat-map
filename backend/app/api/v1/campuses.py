from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.campus import Campus
from app.models.user import User
from app.services import audit
from app.services.georef import fit_calibration

router = APIRouter(prefix="/campuses", tags=["campuses"])


class ControlPoint(BaseModel):
    lat: float = Field(ge=-90, le=90, allow_inf_nan=False)
    lng: float = Field(ge=-180, le=180, allow_inf_nan=False)
    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)


class CalibrationIn(BaseModel):
    control_points: list[ControlPoint] = Field(min_length=3, max_length=12)


class CampusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    map_width: float
    map_height: float
    georef: dict | None
    is_default: bool
    is_active: bool


@router.get("", response_model=list[CampusOut])
async def list_campuses(
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    result = await session.execute(select(Campus).order_by(Campus.name))
    return result.scalars().all()


@router.put("/{campus_id}/calibration", response_model=CampusOut)
async def calibrate_campus(
    campus_id: int,
    data: CalibrationIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.SETTINGS_MANAGE)),
):
    campus = await session.get(Campus, campus_id)
    if campus is None:
        raise HTTPException(status_code=404, detail="Campus not found")

    for point in data.control_points:
        if not (0 <= point.x <= campus.map_width and 0 <= point.y <= campus.map_height):
            raise HTTPException(
                status_code=422, detail="Every control point must lie inside the map area"
            )

    try:
        georef = fit_calibration(
            [(point.lat, point.lng, point.x, point.y) for point in data.control_points]
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error))

    before = campus.georef
    campus.georef = georef
    await session.flush()
    await audit.record(
        session,
        "campus.calibrate",
        entity_type="campus",
        entity_id=campus.id,
        before=before,
        after=georef,
    )
    await session.commit()
    return campus