from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.campus import Building, Campus, Category, Destination
from app.models.network import Node
from app.models.user import User
from app.schemas.building import BuildingIn, BuildingOut, BuildingUpdate
from app.services import audit
from app.services.buildings import (
    audit_view,
    building_select,
    fetch_building,
    refresh_destination_search,
    serialize_building,
)
from app.services.geo import geom_expr, invalid_reason, within_bounds
from app.services.text import building_search_text, normalize

router = APIRouter(prefix="/buildings", tags=["buildings"])

SIMPLE_FIELDS = (
    "code",
    "name",
    "category_id",
    "description",
    "aliases",
    "entrance_node_id",
    "style",
    "is_active",
)
NON_NULL_FIELDS = ("code", "name", "description", "aliases", "footprint", "style", "is_active")
DUPLICATE_CODE = "A building with this code already exists"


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


async def check_refs(
    session: AsyncSession, category_id: int | None, entrance_node_id: int | None
) -> None:
    if category_id is not None:
        category = await session.get(Category, category_id)
        if category is None or category.scope != "building":
            raise HTTPException(status_code=422, detail="Unknown building category")
    if entrance_node_id is not None and await session.get(Node, entrance_node_id) is None:
        raise HTTPException(status_code=422, detail="Unknown entrance node")


async def get_or_404(session: AsyncSession, building_id: int) -> Building:
    building = await session.get(Building, building_id)
    if building is None or building.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Building not found")
    return building


@router.get("", response_model=list[BuildingOut])
async def list_buildings(
    campus_id: int | None = None,
    q: str | None = Query(None, max_length=100),
    limit: int = Query(100, ge=1, le=500),
    after_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    stmt = building_select().order_by(Building.id).limit(limit)
    if campus_id is not None:
        stmt = stmt.where(Building.campus_id == campus_id)
    if after_id is not None:
        stmt = stmt.where(Building.id > after_id)
    if q:
        needle = normalize(q)
        if needle:
            stmt = stmt.where(Building.search_text.contains(needle, autoescape=True))
    result = await session.execute(stmt)
    return [serialize_building(row) for row in result.all()]


@router.get("/{building_id}", response_model=BuildingOut)
async def get_building(
    building_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    data = await fetch_building(session, building_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Building not found")
    return data


@router.post("", response_model=BuildingOut, status_code=201)
async def create_building(
    data: BuildingIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, data.campus_id)
    footprint = data.footprint.model_dump(mode="json")
    label = data.label_point.model_dump(mode="json") if data.label_point else None
    await check_geometry(session, footprint, campus)
    if label:
        await check_geometry(session, label, campus)
    await check_refs(session, data.category_id, data.entrance_node_id)

    building = Building(
        campus_id=campus.id,
        code=data.code,
        name=data.name,
        category_id=data.category_id,
        description=data.description,
        aliases=data.aliases,
        footprint=geom_expr(footprint),
        label_point=geom_expr(label) if label else func.ST_PointOnSurface(geom_expr(footprint)),
        entrance_node_id=data.entrance_node_id,
        style=data.style,
        search_text=building_search_text(data.name, data.code, data.aliases),
        is_active=data.is_active,
        created_by_id=user.id,
        updated_by_id=user.id,
    )
    session.add(building)
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status_code=409, detail=DUPLICATE_CODE)

    result = await fetch_building(session, building.id)
    await audit.record(
        session,
        "building.create",
        entity_type="building",
        entity_id=building.id,
        after=audit_view(result),
    )
    await session.commit()
    return result


@router.patch("/{building_id}", response_model=BuildingOut)
async def update_building(
    building_id: int,
    data: BuildingUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    building = await get_or_404(session, building_id)
    campus = await session.get(Campus, building.campus_id)
    before = audit_view(await fetch_building(session, building_id))
    fields = data.model_dump(exclude_unset=True, mode="json")

    for key in NON_NULL_FIELDS:
        if key in fields and fields[key] is None:
            raise HTTPException(status_code=422, detail=f"{key} cannot be empty")

    await check_refs(session, fields.get("category_id"), fields.get("entrance_node_id"))

    new_footprint = fields.get("footprint")
    new_label = fields.get("label_point")
    if new_footprint is not None:
        await check_geometry(session, new_footprint, campus)
        building.footprint = geom_expr(new_footprint)
    if new_label is not None:
        await check_geometry(session, new_label, campus)
        building.label_point = geom_expr(new_label)
    elif new_footprint is not None or "label_point" in fields:
        source = geom_expr(new_footprint) if new_footprint is not None else Building.footprint
        building.label_point = func.ST_PointOnSurface(source)

    for key in SIMPLE_FIELDS:
        if key in fields:
            setattr(building, key, fields[key])

    if {"name", "code", "aliases"} & fields.keys():
        building.search_text = building_search_text(
            building.name, building.code, list(building.aliases or [])
        )
        await refresh_destination_search(session, building)

    building.updated_by_id = user.id
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status_code=409, detail=DUPLICATE_CODE)

    result = await fetch_building(session, building_id)
    await audit.record(
        session,
        "building.update",
        entity_type="building",
        entity_id=building_id,
        before=before,
        after=audit_view(result),
    )
    await session.commit()
    return result


@router.delete("/{building_id}", status_code=204)
async def delete_building(
    building_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    building = await get_or_404(session, building_id)
    before = audit_view(await fetch_building(session, building_id))
    building.deleted_at = func.now()
    building.is_active = False
    building.updated_by_id = user.id
    await session.execute(
        update(Destination)
        .where(Destination.building_id == building_id, Destination.deleted_at.is_(None))
        .values(deleted_at=func.now(), is_active=False)
    )
    await audit.record(
        session,
        "building.delete",
        entity_type="building",
        entity_id=building_id,
        before=before,
    )
    await session.commit()
    return Response(status_code=204)