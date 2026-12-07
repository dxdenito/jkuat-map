from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.campus import Building, Destination
from app.models.user import User
from app.schemas.destination import DestinationIn, DestinationOut, DestinationUpdate
from app.services import audit
from app.services.text import destination_search_text, normalize

router = APIRouter(tags=["destinations"])

NON_NULL_FIELDS = ("kind", "name", "aliases", "description", "is_active")


def destination_view(destination: Destination) -> dict:
    return {
        "id": destination.id,
        "building_id": destination.building_id,
        "kind": destination.kind,
        "name": destination.name,
        "aliases": list(destination.aliases or []),
        "description": destination.description,
        "floor": destination.floor,
        "is_active": destination.is_active,
    }


async def building_or_404(session: AsyncSession, building_id: int) -> Building:
    building = await session.get(Building, building_id)
    if building is None or building.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Building not found")
    return building


async def destination_or_404(session: AsyncSession, destination_id: int) -> Destination:
    destination = await session.get(Destination, destination_id)
    if destination is None or destination.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Destination not found")
    return destination


def search_text_for(destination: Destination, building: Building) -> str:
    return destination_search_text(
        destination.name,
        destination.kind,
        building.name,
        building.code,
        list(destination.aliases or []),
    )


@router.get("/buildings/{building_id}/destinations", response_model=list[DestinationOut])
async def list_destinations(
    building_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    await building_or_404(session, building_id)
    result = await session.execute(
        select(Destination)
        .where(Destination.building_id == building_id, Destination.deleted_at.is_(None))
        .order_by(Destination.name)
        .limit(500)
    )
    return result.scalars().all()


@router.post(
    "/buildings/{building_id}/destinations", response_model=DestinationOut, status_code=201
)
async def create_destination(
    building_id: int,
    data: DestinationIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.CONTENT_EDIT)),
):
    building = await building_or_404(session, building_id)
    destination = Destination(
        building_id=building_id,
        kind=data.kind,
        name=data.name,
        aliases=data.aliases,
        description=data.description,
        floor=data.floor,
        is_active=data.is_active,
        created_by_id=user.id,
        updated_by_id=user.id,
    )
    destination.search_text = search_text_for(destination, building)
    session.add(destination)
    await session.flush()
    await session.refresh(destination)
    await audit.record(
        session,
        "destination.create",
        entity_type="destination",
        entity_id=destination.id,
        after=destination_view(destination),
        meta={"building_id": building_id},
    )
    await session.commit()
    return destination


@router.get("/destinations/{destination_id}", response_model=DestinationOut)
async def get_destination(
    destination_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    return await destination_or_404(session, destination_id)


@router.patch("/destinations/{destination_id}", response_model=DestinationOut)
async def update_destination(
    destination_id: int,
    data: DestinationUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.CONTENT_EDIT)),
):
    destination = await destination_or_404(session, destination_id)
    before = destination_view(destination)
    fields = data.model_dump(exclude_unset=True)
    for key in NON_NULL_FIELDS:
        if key in fields and fields[key] is None:
            raise HTTPException(status_code=422, detail=f"{key} cannot be empty")
    for key, value in fields.items():
        setattr(destination, key, value)
    if {"name", "kind", "aliases"} & fields.keys():
        building = await session.get(Building, destination.building_id)
        destination.search_text = search_text_for(destination, building)
    destination.updated_by_id = user.id
    await session.flush()
    await session.refresh(destination)
    await audit.record(
        session,
        "destination.update",
        entity_type="destination",
        entity_id=destination.id,
        before=before,
        after=destination_view(destination),
        meta={"building_id": destination.building_id},
    )
    await session.commit()
    return destination


@router.delete("/destinations/{destination_id}", status_code=204)
async def delete_destination(
    destination_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.CONTENT_EDIT)),
):
    destination = await destination_or_404(session, destination_id)
    before = destination_view(destination)
    destination.deleted_at = func.now()
    destination.is_active = False
    destination.updated_by_id = user.id
    await audit.record(
        session,
        "destination.delete",
        entity_type="destination",
        entity_id=destination_id,
        before=before,
        meta={"building_id": destination.building_id},
    )
    await session.commit()
    return Response(status_code=204)

class DestinationListOut(DestinationOut):
    building_name: str
    building_code: str


@router.get("/destinations", response_model=list[DestinationListOut])
async def search_destinations(
    q: str | None = Query(None, max_length=100),
    building_id: int | None = None,
    limit: int = Query(50, ge=1, le=200),
    after_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    stmt = (
        select(Destination, Building.name, Building.code)
        .join(Building, Building.id == Destination.building_id)
        .where(Destination.deleted_at.is_(None), Building.deleted_at.is_(None))
        .order_by(Destination.id)
        .limit(limit)
    )
    if building_id is not None:
        stmt = stmt.where(Destination.building_id == building_id)
    if after_id is not None:
        stmt = stmt.where(Destination.id > after_id)
    if q:
        needle = normalize(q)
        if needle:
            stmt = stmt.where(Destination.search_text.contains(needle, autoescape=True))
    rows = (await session.execute(stmt)).all()
    return [
        DestinationListOut.model_validate(
            {
                **DestinationOut.model_validate(destination).model_dump(),
                "building_name": name,
                "building_code": code,
            }
        )
        for destination, name, code in rows
    ]