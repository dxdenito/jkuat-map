from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.campus import Campus
from app.models.network import Edge, Node
from app.models.user import User
from app.schemas.network import NodeIn, NodeKind, NodeOut, NodeUpdate
from app.services import audit
from app.services.geo import geom_expr
from app.services.map_access import check_geometry, resolve_campus
from app.services.network import fetch_node, node_select, serialize_node

router = APIRouter(prefix="/nodes", tags=["nodes"])


async def get_or_404(session: AsyncSession, node_id: int) -> Node:
    node = await session.get(Node, node_id)
    if node is None:
        raise HTTPException(status_code=404, detail="Node not found")
    return node


async def move_edge_endpoints(session: AsyncSession, node_id: int, point: dict) -> None:
    target = geom_expr(point)
    start = func.ST_SetPoint(Edge.geom, 0, target)
    end = func.ST_SetPoint(Edge.geom, func.ST_NPoints(Edge.geom) - 1, target)
    await session.execute(
        update(Edge)
        .where(Edge.from_node_id == node_id, Edge.deleted_at.is_(None))
        .values(geom=start, length=func.ST_Length(start), updated_at=func.now())
    )
    await session.execute(
        update(Edge)
        .where(Edge.to_node_id == node_id, Edge.deleted_at.is_(None))
        .values(geom=end, length=func.ST_Length(end), updated_at=func.now())
    )


@router.get("", response_model=list[NodeOut])
async def list_nodes(
    campus_id: int | None = None,
    kind: NodeKind | None = None,
    limit: int = Query(500, ge=1, le=2000),
    after_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    stmt = node_select().order_by(Node.id).limit(limit)
    if campus_id is not None:
        stmt = stmt.where(Node.campus_id == campus_id)
    if kind:
        stmt = stmt.where(Node.kind == kind)
    if after_id is not None:
        stmt = stmt.where(Node.id > after_id)
    result = await session.execute(stmt)
    return [serialize_node(row) for row in result.all()]


@router.get("/{node_id}", response_model=NodeOut)
async def get_node(
    node_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    data = await fetch_node(session, node_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Node not found")
    return data


@router.post("", response_model=NodeOut, status_code=201)
async def create_node(
    data: NodeIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, data.campus_id)
    point = data.point.model_dump(mode="json")
    await check_geometry(session, point, campus)
    node = Node(
        campus_id=campus.id, kind=data.kind, name=data.name, geom=geom_expr(point)
    )
    session.add(node)
    await session.flush()
    result = await fetch_node(session, node.id)
    await audit.record(
        session, "node.create", entity_type="node", entity_id=node.id, after=result
    )
    await session.commit()
    return result


@router.patch("/{node_id}", response_model=NodeOut)
async def update_node(
    node_id: int,
    data: NodeUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    node = await get_or_404(session, node_id)
    before = await fetch_node(session, node_id)
    fields = data.model_dump(exclude_unset=True, mode="json")
    for key in ("kind", "point", "is_active"):
        if key in fields and fields[key] is None:
            raise HTTPException(status_code=422, detail=f"{key} cannot be empty")

    point = fields.get("point")
    if point is not None:
        campus = await session.get(Campus, node.campus_id)
        await check_geometry(session, point, campus)
        node.geom = geom_expr(point)
        await move_edge_endpoints(session, node_id, point)

    for key in ("kind", "name", "is_active"):
        if key in fields:
            setattr(node, key, fields[key])
    await session.flush()

    result = await fetch_node(session, node_id)
    await audit.record(
        session,
        "node.update",
        entity_type="node",
        entity_id=node_id,
        before=before,
        after=result,
    )
    await session.commit()
    return result


@router.delete("/{node_id}", status_code=204)
async def delete_node(
    node_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    node = await get_or_404(session, node_id)
    before = await fetch_node(session, node_id)
    count = (
        await session.execute(
            select(func.count())
            .select_from(Edge)
            .where(
                or_(Edge.from_node_id == node_id, Edge.to_node_id == node_id),
                Edge.deleted_at.is_(None),
            )
        )
    ).scalar_one()
    if count:
        raise HTTPException(
            status_code=409, detail=f"Remove the {count} connected edge(s) first"
        )
    await session.delete(node)
    await audit.record(
        session, "node.delete", entity_type="node", entity_id=node_id, before=before
    )
    await session.commit()
    return Response(status_code=204)