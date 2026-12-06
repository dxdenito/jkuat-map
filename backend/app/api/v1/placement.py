from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.campus import Building, Campus
from app.models.user import User
from app.schemas.common import Name120
from app.services import audit
from app.services.map_access import resolve_campus
from app.services.network_edit import place_entrance, place_gate, prune_nodes, remove_entrance
from app.services.network_snapshot import network_payload

router = APIRouter(tags=["placement"])


class PointIn(BaseModel):
    x: float = Field(allow_inf_nan=False, ge=-1000000, le=1000000)
    y: float = Field(allow_inf_nan=False, ge=-1000000, le=1000000)


class GateIn(PointIn):
    campus_id: int | None = None
    name: Name120 = "New gate"


async def get_building(session: AsyncSession, building_id: int) -> tuple[Building, Campus]:
    building = await session.get(Building, building_id)
    if building is None or building.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Building not found")
    campus = await session.get(Campus, building.campus_id)
    return building, campus


@router.post("/buildings/{building_id}/entrance")
async def set_entrance(
    building_id: int,
    data: PointIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    building, campus = await get_building(session, building_id)
    previous = building.entrance_node_id
    entrance_id = await place_entrance(session, campus, building, data.x, data.y, user.id)
    await prune_nodes(session, campus.id)
    await audit.record(
        session,
        "building.entrance.set",
        entity_type="building",
        entity_id=building_id,
        before={"entrance_node_id": previous},
        after={"entrance_node_id": entrance_id},
    )
    payload = await network_payload(session, campus.id)
    await session.commit()
    return {**payload, "entrance_node_id": entrance_id}


@router.delete("/buildings/{building_id}/entrance")
async def clear_entrance(
    building_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    building, campus = await get_building(session, building_id)
    previous = building.entrance_node_id
    await remove_entrance(session, building, user.id)
    await prune_nodes(session, campus.id)
    await audit.record(
        session,
        "building.entrance.remove",
        entity_type="building",
        entity_id=building_id,
        before={"entrance_node_id": previous},
        after={"entrance_node_id": None},
    )
    payload = await network_payload(session, campus.id)
    await session.commit()
    return {**payload, "entrance_node_id": None}


@router.post("/network/gate")
async def create_gate(
    data: GateIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, data.campus_id)
    node_id = await place_gate(session, campus, data.x, data.y, data.name, user.id)
    await audit.record(
        session,
        "network.gate.create",
        entity_type="node",
        entity_id=node_id,
        meta={"name": data.name},
    )
    payload = await network_payload(session, campus.id)
    await session.commit()
    return {**payload, "node_id": node_id}