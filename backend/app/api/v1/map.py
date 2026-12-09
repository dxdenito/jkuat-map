import json
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.feature import MapVersion
from app.models.user import User
from app.services import audit
from app.services.map_access import resolve_campus
from app.services.notifications import notify
from app.services.publish import build_snapshot, compact, latest_snapshot, publish
from app.schemas.restore import RestoreIn, RestoreTarget
from app.services.restore import restore_working_copy

router = APIRouter(prefix="/map", tags=["map"])


class PublishIn(BaseModel):
    campus_id: int | None = None
    note: str = Field("", max_length=255)


class PublishOut(BaseModel):
    version: int
    etag: str
    published_at: datetime
    stats: dict
    warnings: list[str]


class VersionOut(BaseModel):
    id: int
    version: int
    note: str
    etag: str
    published_by: int | None
    published_at: datetime
    stats: dict


@router.get("/working")
async def working_copy(
    campus_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, campus_id)
    snapshot, _, _ = await build_snapshot(session, campus, 0)
    return Response(
        content=compact(snapshot),
        media_type="application/json",
        headers={"Cache-Control": "no-store"},
    )


@router.post("/publish", response_model=PublishOut)
async def publish_map(
    data: PublishIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_PUBLISH)),
):
    campus = await resolve_campus(session, data.campus_id)
    try:
        row, warnings = await publish(session, campus, user, data.note.strip())
    except IntegrityError:
        raise HTTPException(
            status_code=409, detail="Another publish was in progress. Please try again."
        )
    await audit.record(
        session,
        "map.publish",
        entity_type="map_version",
        entity_id=row.id,
        meta={
            "campus_id": campus.id,
            "version": row.version,
            "note": row.note,
            "stats": row.stats,
            "warnings": warnings,
        },
    )
    await notify(
        session,
        kind="map.published",
        title=f"Map version {row.version} published",
        body=f"{user.email} published the {campus.name} map.",
        roles=["super_admin", "admin"],
        link="/admin",
    )
    await session.commit()
    return PublishOut(
        version=row.version,
        etag=row.etag,
        published_at=row.published_at,
        stats=row.stats,
        warnings=warnings,
    )


@router.get("/versions", response_model=list[VersionOut])
async def list_versions(
    campus_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    campus = await resolve_campus(session, campus_id)
    rows = await session.execute(
        select(
            MapVersion.id,
            MapVersion.version,
            MapVersion.note,
            MapVersion.etag,
            MapVersion.published_by,
            MapVersion.published_at,
            MapVersion.stats,
        )
        .where(MapVersion.campus_id == campus.id)
        .order_by(MapVersion.id.desc())
        .limit(50)
    )
    return [
        VersionOut(
            id=row[0],
            version=row[1],
            note=row[2],
            etag=row[3],
            published_by=row[4],
            published_at=row[5],
            stats=row[6],
        )
        for row in rows.all()
    ]

def target_of(source: RestoreTarget) -> dict[str, list[dict]]:
    return {
        "buildings": [item.model_dump(mode="json") for item in source.buildings],
        "features": [item.model_dump(mode="json") for item in source.features],
        "nodes": [item.model_dump(mode="json") for item in source.nodes],
        "edges": [item.model_dump(mode="json") for item in source.edges],
    }


async def fresh_working_copy(session: AsyncSession, campus) -> Response:
    await session.flush()
    session.expire_all()
    snapshot, _, _ = await build_snapshot(session, campus, 0)
    return Response(
        content=compact(snapshot),
        media_type="application/json",
        headers={"Cache-Control": "no-store"},
    )


@router.post("/restore")
async def restore(
    data: RestoreIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, data.campus_id)
    try:
        summary = await restore_working_copy(session, campus, target_of(data), user.id, True)
    except IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="That change conflicts with newer changes and cannot be restored",
        )
    await audit.record(session, "map.restore", meta=summary)
    response = await fresh_working_copy(session, campus)
    await session.commit()
    return response


@router.post("/revert")
async def revert(
    campus_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, campus_id)
    latest = await latest_snapshot(session, campus.id)
    if latest is None:
        raise HTTPException(status_code=404, detail="Nothing has been published yet")
    raw = json.loads(latest[2])
    target = target_of(RestoreTarget.model_validate(raw))
    destinations = {
        building["id"]: building.get("destinations", []) for building in raw.get("buildings", [])
    }
    try:
        summary = await restore_working_copy(
            session, campus, target, user.id, False, destinations
        )
    except IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="The published map conflicts with newer changes and cannot be restored",
        )
    await audit.record(session, "map.revert", meta={"published_version": raw.get("version"), **summary})
    response = await fresh_working_copy(session, campus)
    await session.commit()
    return response