from datetime import datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.campus import Campus
from app.models.user import User
from app.services import audit
from app.services.georef import fit_calibration
from app.services.underlay import MAX_BYTES, map_extent, process_image, underlay_file, write_file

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
    underlay_path: str | None
    updated_at: datetime
    is_default: bool
    is_active: bool


async def get_campus(session: AsyncSession, campus_id: int) -> Campus:
    campus = await session.get(Campus, campus_id)
    if campus is None:
        raise HTTPException(status_code=404, detail="Campus not found")
    return campus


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
    campus = await get_campus(session, campus_id)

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
    await session.refresh(campus)
    return campus


@router.post("/{campus_id}/underlay", response_model=CampusOut)
async def upload_underlay(
    campus_id: int,
    file: UploadFile = File(...),
    resize_map: bool = Form(False),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await get_campus(session, campus_id)
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="The image is larger than 20 MB")
    try:
        content, width, height = await run_in_threadpool(process_image, data)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error))

    new_height = None
    if resize_map:
        new_height = round(campus.map_width * height / width, 2)
        max_x, max_y = await map_extent(session, campus.id)
        if max_x > campus.map_width or max_y > new_height:
            raise HTTPException(
                status_code=409,
                detail="Existing map items would fall outside the resized map. Remove them first.",
            )

    await run_in_threadpool(write_file, underlay_file(campus.id), content)
    campus.underlay_path = f"underlay/{campus.id}.webp"
    if new_height is not None:
        campus.map_height = new_height
    await session.flush()
    await audit.record(
        session,
        "campus.underlay.upload",
        entity_type="campus",
        entity_id=campus.id,
        meta={"width": width, "height": height, "resized_map": resize_map},
    )
    await session.commit()
    await session.refresh(campus)
    return campus


@router.get("/{campus_id}/underlay")
async def get_underlay(
    campus_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    campus = await get_campus(session, campus_id)
    path = underlay_file(campus.id)
    if not campus.underlay_path or not path.exists():
        raise HTTPException(status_code=404, detail="No reference map has been uploaded")
    return FileResponse(
        path, media_type="image/webp", headers={"Cache-Control": "private, max-age=3600"}
    )


@router.delete("/{campus_id}/underlay", response_model=CampusOut)
async def delete_underlay(
    campus_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await get_campus(session, campus_id)
    path = underlay_file(campus.id)
    if path.exists():
        path.unlink()
    campus.underlay_path = None
    await session.flush()
    await audit.record(
        session, "campus.underlay.remove", entity_type="campus", entity_id=campus.id
    )
    await session.commit()
    await session.refresh(campus)
    return campus