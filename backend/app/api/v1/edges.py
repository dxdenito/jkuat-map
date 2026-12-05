import math

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.campus import Campus
from app.models.network import Edge, Node
from app.models.user import User
from app.schemas.geometry import LineStringGeometry
from app.schemas.network import EdgeIn, EdgeKind, EdgeOut, EdgeUpdate
from app.services import audit
from app.services.geo import geom_expr
from app.services.map_access import check_geometry, resolve_campus
from app.services.network import edge_audit_view, edge_select, fetch_edge, serialize_edge

router = APIRouter(prefix="/edges", tags=["edges"])

SNAP_TOLERANCE = 15.0
NON_NULL_FIELDS = ("kind", "path", "pedestrian_ok", "restricted", "one_way", "is_active")


async def load_endpoints(session: AsyncSession, from_id: int, to_id: int) -> dict[int, tuple]:
    if from_id == to_id:
        raise HTTPException(status_code=422, detail="An edge must connect two different nodes")
    rows = (
        await session.execute(
            select(
                Node.id,
                Node.campus_id,
                Node.is_active,
                func.ST_X(Node.geom),
                func.ST_Y(Node.geom),
            ).where(Node.id.in_([from_id, to_id]))
        )
    ).all()
    found = {row[0]: row for row in rows}
    for node_id in (from_id, to_id):
        if node_id not in found:
            raise HTTPException(status_code=422, detail=f"Unknown node {node_id}")
        if not found[node_id][2]:
            raise HTTPException(status_code=422, detail=f"Node {node_id} is inactive")
    if found[from_id][1] != found[to_id][1]:
        raise HTTPException(status_code=422, detail="Nodes belong to different campuses")
    return found


def snapped_line(start: tuple, end: tuple, path: LineStringGeometry | None) -> dict:
    if path is None:
        return {"type": "LineString", "coordinates": [list(start), list(end)]}
    points = [list(point) for point in path.coordinates]
    near_start = math.hypot(points[0][0] - start[0], points[0][1] - start[1])
    near_end = math.hypot(points[-1][0] - end[0], points[-1][1] - end[1])
    if near_start > SNAP_TOLERANCE or near_end > SNAP_TOLERANCE:
        raise HTTPException(
            status_code=422, detail="The path must start and end close to its nodes"
        )
    points[0] = list(start)
    points[-1] = list(end)
    return {"type": "LineString", "coordinates": points}


def endpoint_xy(found: dict[int, tuple], node_id: int) -> tuple[float, float]:
    row = found[node_id]
    return (row[3], row[4])


async def get_or_404(session: AsyncSession, edge_id: int) -> Edge:
    edge = await session.get(Edge, edge_id)
    if edge is None or edge.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Edge not found")
    return edge


@router.get("", response_model=list[EdgeOut])
async def list_edges(
    campus_id: int | None = None,
    kind: EdgeKind | None = None,
    limit: int = Query(1000, ge=1, le=5000),
    after_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    stmt = edge_select().order_by(Edge.id).limit(limit)
    if campus_id is not None:
        stmt = stmt.where(Edge.campus_id == campus_id)
    if kind:
        stmt = stmt.where(Edge.kind == kind)
    if after_id is not None:
        stmt = stmt.where(Edge.id > after_id)
    result = await session.execute(stmt)
    return [serialize_edge(row) for row in result.all()]


@router.get("/{edge_id}", response_model=EdgeOut)
async def get_edge(
    edge_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    data = await fetch_edge(session, edge_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Edge not found")
    return data


@router.post("", response_model=EdgeOut, status_code=201)
async def create_edge(
    data: EdgeIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    found = await load_endpoints(session, data.from_node_id, data.to_node_id)
    campus = await resolve_campus(session, found[data.from_node_id][1])
    line = snapped_line(
        endpoint_xy(found, data.from_node_id), endpoint_xy(found, data.to_node_id), data.path
    )
    await check_geometry(session, line, campus)

    edge = Edge(
        campus_id=campus.id,
        from_node_id=data.from_node_id,
        to_node_id=data.to_node_id,
        kind=data.kind,
        name=data.name,
        geom=geom_expr(line),
        length=func.ST_Length(geom_expr(line)),
        pedestrian_ok=data.pedestrian_ok,
        restricted=data.restricted,
        one_way=data.one_way,
        is_active=data.is_active,
        created_by_id=user.id,
        updated_by_id=user.id,
    )
    session.add(edge)
    await session.flush()

    result = await fetch_edge(session, edge.id)
    await audit.record(
        session,
        "edge.create",
        entity_type="edge",
        entity_id=edge.id,
        after=edge_audit_view(result),
    )
    await session.commit()
    return result


@router.patch("/{edge_id}", response_model=EdgeOut)
async def update_edge(
    edge_id: int,
    data: EdgeUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    edge = await get_or_404(session, edge_id)
    before = edge_audit_view(await fetch_edge(session, edge_id))
    fields = data.model_dump(exclude_unset=True, mode="json")
    for key in NON_NULL_FIELDS:
        if key in fields and fields[key] is None:
            raise HTTPException(status_code=422, detail=f"{key} cannot be empty")

    if "path" in fields:
        found = await load_endpoints(session, edge.from_node_id, edge.to_node_id)
        campus = await session.get(Campus, edge.campus_id)
        line = snapped_line(
            endpoint_xy(found, edge.from_node_id),
            endpoint_xy(found, edge.to_node_id),
            LineStringGeometry(**fields["path"]),
        )
        await check_geometry(session, line, campus)
        edge.geom = geom_expr(line)
        edge.length = func.ST_Length(geom_expr(line))

    for key in ("kind", "name", "pedestrian_ok", "restricted", "one_way", "is_active"):
        if key in fields:
            setattr(edge, key, fields[key])
    edge.updated_by_id = user.id
    await session.flush()

    result = await fetch_edge(session, edge_id)
    await audit.record(
        session,
        "edge.update",
        entity_type="edge",
        entity_id=edge_id,
        before=before,
        after=edge_audit_view(result),
    )
    await session.commit()
    return result


@router.delete("/{edge_id}", status_code=204)
async def delete_edge(
    edge_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    edge = await get_or_404(session, edge_id)
    before = edge_audit_view(await fetch_edge(session, edge_id))
    edge.deleted_at = func.now()
    edge.is_active = False
    edge.updated_by_id = user.id
    await audit.record(
        session, "edge.delete", entity_type="edge", entity_id=edge_id, before=before
    )
    await session.commit()
    return Response(status_code=204)