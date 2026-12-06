from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.network import Edge
from app.models.user import User
from app.schemas.draw import ConnectIn, DrawIn
from app.services import audit
from app.services.map_access import resolve_campus
from app.services.network import network_health
from app.services.network_edit import connect_node, draw_chain, prune_nodes
from app.services.network_snapshot import network_payload

router = APIRouter(prefix="/network", tags=["network"])


@router.get("/health")
async def health(
    campus_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    campus = await resolve_campus(session, campus_id)
    return await network_health(session, campus.id)


@router.get("")
async def network(
    campus_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, campus_id)
    return await network_payload(session, campus.id)


@router.post("/draw")
async def draw(
    data: DrawIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, data.campus_id)
    created = await draw_chain(session, campus, user.id, data.kind, data.name, data.points)
    await audit.record(
        session,
        "network.draw",
        entity_type="edge",
        entity_id=created[0],
        meta={"kind": data.kind, "edges": created, "points": len(data.points)},
    )
    payload = await network_payload(session, campus.id)
    await session.commit()
    return {**payload, "created": {"edges": created}}


@router.post("/connect")
async def connect(
    data: ConnectIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, data.campus_id)
    target = await connect_node(session, campus, data.node_id, data.x, data.y, user.id)
    await audit.record(
        session,
        "network.connect",
        entity_type="node",
        entity_id=data.node_id,
        meta={"merged_into": target},
    )
    payload = await network_payload(session, campus.id)
    await session.commit()
    return payload


@router.post("/prune")
async def prune(
    campus_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, campus_id)
    removed = await prune_nodes(session, campus.id)
    if removed:
        await audit.record(session, "network.prune", meta={"removed_nodes": removed})
    payload = await network_payload(session, campus.id)
    await session.commit()
    return payload


@router.post("/edges/{edge_id}/reverse")
async def reverse_edge(
    edge_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    edge = await session.get(Edge, edge_id)
    if edge is None or edge.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Edge not found")
    await session.execute(
        update(Edge)
        .where(Edge.id == edge_id)
        .values(
            from_node_id=edge.to_node_id,
            to_node_id=edge.from_node_id,
            geom=func.ST_Reverse(Edge.geom),
            updated_at=func.now(),
            updated_by_id=user.id,
        )
    )
    await audit.record(session, "edge.reverse", entity_type="edge", entity_id=edge_id)
    payload = await network_payload(session, edge.campus_id)
    await session.commit()
    return payload