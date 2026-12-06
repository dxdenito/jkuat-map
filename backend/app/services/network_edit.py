import math
from typing import Any

from fastapi import HTTPException
from sqlalchemy import delete, func, select, union, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.campus import Building, Campus
from app.models.feature import Feature
from app.models.network import Edge, Node
from app.schemas.draw import DrawPoint
from app.services.geo import geom_expr, invalid_reason

SNAP_DISTANCE = 12.0
NODE_EPSILON = 0.5


def point_json(x: float, y: float) -> dict[str, Any]:
    return {"type": "Point", "coordinates": [x, y]}


async def node_xy(session: AsyncSession, node_id: int) -> tuple[float, float]:
    await session.flush()
    row = (
        await session.execute(
            select(func.ST_X(Node.geom), func.ST_Y(Node.geom)).where(Node.id == node_id)
        )
    ).one()
    return float(row[0]), float(row[1])


async def nearest_node(
    session: AsyncSession,
    campus_id: int,
    x: float,
    y: float,
    within: float,
    exclude: int | None = None,
) -> Node | None:
    point = geom_expr(point_json(x, y))
    distance = func.ST_Distance(Node.geom, point)
    conditions = [
        Node.campus_id == campus_id,
        Node.is_active.is_(True),
        func.ST_DWithin(Node.geom, point, within),
    ]
    if exclude is not None:
        conditions.append(Node.id != exclude)
    row = (
        await session.execute(select(Node).where(*conditions).order_by(distance).limit(1))
    ).first()
    return row[0] if row else None


async def nearest_edge(
    session: AsyncSession,
    campus_id: int,
    x: float,
    y: float,
    within: float,
    exclude_node: int | None = None,
) -> Edge | None:
    point = geom_expr(point_json(x, y))
    distance = func.ST_Distance(Edge.geom, point)
    conditions = [
        Edge.campus_id == campus_id,
        Edge.deleted_at.is_(None),
        Edge.is_active.is_(True),
        func.ST_DWithin(Edge.geom, point, within),
    ]
    if exclude_node is not None:
        conditions.append(Edge.from_node_id != exclude_node)
        conditions.append(Edge.to_node_id != exclude_node)
    row = (
        await session.execute(select(Edge).where(*conditions).order_by(distance).limit(1))
    ).first()
    return row[0] if row else None


async def split_edge(session: AsyncSession, edge: Edge, x: float, y: float, user_id: int) -> int:
    await session.flush()
    point = geom_expr(point_json(x, y))
    fraction = float(
        (
            await session.execute(select(func.ST_LineLocatePoint(Edge.geom, point)).where(Edge.id == edge.id))
        ).scalar_one()
    )
    projected = func.ST_LineInterpolatePoint(Edge.geom, fraction)
    px, py = (
        await session.execute(
            select(func.ST_X(projected), func.ST_Y(projected)).where(Edge.id == edge.id)
        )
    ).one()

    for node_id in (edge.from_node_id, edge.to_node_id):
        nx, ny = await node_xy(session, node_id)
        if math.hypot(px - nx, py - ny) <= NODE_EPSILON:
            return node_id

    interpolated = (
        select(func.ST_LineInterpolatePoint(Edge.geom, fraction))
        .where(Edge.id == edge.id)
        .scalar_subquery()
    )
    node = Node(campus_id=edge.campus_id, kind="junction", geom=interpolated)
    session.add(node)
    await session.flush()

    second = (
        select(func.ST_LineSubstring(Edge.geom, fraction, 1))
        .where(Edge.id == edge.id)
        .scalar_subquery()
    )
    session.add(
        Edge(
            campus_id=edge.campus_id,
            from_node_id=node.id,
            to_node_id=edge.to_node_id,
            kind=edge.kind,
            name=edge.name,
            geom=second,
            length=func.ST_Length(second),
            pedestrian_ok=edge.pedestrian_ok,
            restricted=edge.restricted,
            one_way=edge.one_way,
            is_active=edge.is_active,
            created_by_id=user_id,
            updated_by_id=user_id,
        )
    )
    await session.flush()

    first = func.ST_LineSubstring(Edge.geom, 0, fraction)
    await session.execute(
        update(Edge)
        .where(Edge.id == edge.id)
        .values(
            geom=first,
            to_node_id=node.id,
            length=func.ST_Length(first),
            updated_at=func.now(),
            updated_by_id=user_id,
        )
    )
    return node.id


async def resolve_junction(
    session: AsyncSession, campus_id: int, point: DrawPoint, user_id: int
) -> int:
    snap = point.snap
    if snap is not None and snap.type == "node" and snap.id is not None:
        node = await session.get(Node, snap.id)
        if node is None or node.campus_id != campus_id or not node.is_active:
            raise HTTPException(status_code=422, detail="That junction no longer exists")
        return node.id
    if snap is not None and snap.type == "edge":
        edge = await nearest_edge(session, campus_id, point.x, point.y, SNAP_DISTANCE * 1.5)
        if edge is not None:
            return await split_edge(session, edge, point.x, point.y, user_id)
    existing = await nearest_node(session, campus_id, point.x, point.y, NODE_EPSILON)
    if existing is not None:
        return existing.id
    node = Node(campus_id=campus_id, kind="junction", geom=geom_expr(point_json(point.x, point.y)))
    session.add(node)
    await session.flush()
    return node.id


async def draw_chain(
    session: AsyncSession,
    campus: Campus,
    user_id: int,
    kind: str,
    name: str | None,
    points: list[DrawPoint],
) -> list[int]:
    for point in points:
        if not (0 <= point.x <= campus.map_width and 0 <= point.y <= campus.map_height):
            raise HTTPException(status_code=422, detail="Roads must stay inside the map area")

    junction_indexes = [
        index
        for index, point in enumerate(points)
        if index == 0 or index == len(points) - 1 or point.snap is not None
    ]

    node_ids: list[int] = []
    coordinates: list[tuple[float, float]] = []
    for index in junction_indexes:
        node_id = await resolve_junction(session, campus.id, points[index], user_id)
        node_ids.append(node_id)
        coordinates.append(await node_xy(session, node_id))

    created: list[int] = []
    for position in range(len(junction_indexes) - 1):
        first, last = junction_indexes[position], junction_indexes[position + 1]
        start_node, end_node = node_ids[position], node_ids[position + 1]
        if start_node == end_node:
            raise HTTPException(
                status_code=422, detail="A road must connect two different points"
            )
        middle = [(point.x, point.y) for point in points[first + 1 : last]]
        line = {
            "type": "LineString",
            "coordinates": [
                list(coordinates[position]),
                *[list(item) for item in middle],
                list(coordinates[position + 1]),
            ],
        }
        reason = await invalid_reason(session, line)
        if reason:
            raise HTTPException(status_code=422, detail=f"Invalid road shape: {reason}")
        edge = Edge(
            campus_id=campus.id,
            from_node_id=start_node,
            to_node_id=end_node,
            kind=kind,
            name=name,
            geom=geom_expr(line),
            length=func.ST_Length(geom_expr(line)),
            created_by_id=user_id,
            updated_by_id=user_id,
        )
        session.add(edge)
        await session.flush()
        created.append(edge.id)
    return created


async def merge_nodes(session: AsyncSession, source: int, target: int, user_id: int) -> None:
    await session.flush()
    target_geom = select(Node.geom).where(Node.id == target).scalar_subquery()
    start = func.ST_SetPoint(Edge.geom, 0, target_geom)
    end = func.ST_SetPoint(Edge.geom, func.ST_NPoints(Edge.geom) - 1, target_geom)

    await session.execute(
        update(Edge)
        .where(Edge.from_node_id == source, Edge.deleted_at.is_(None))
        .values(
            from_node_id=target,
            geom=start,
            length=func.ST_Length(start),
            updated_at=func.now(),
            updated_by_id=user_id,
        )
    )
    await session.execute(
        update(Edge)
        .where(Edge.to_node_id == source, Edge.deleted_at.is_(None))
        .values(
            to_node_id=target,
            geom=end,
            length=func.ST_Length(end),
            updated_at=func.now(),
            updated_by_id=user_id,
        )
    )
    await session.execute(
        update(Edge)
        .where(Edge.from_node_id == Edge.to_node_id, Edge.deleted_at.is_(None))
        .values(deleted_at=func.now(), is_active=False)
    )
    await session.execute(
        update(Building).where(Building.entrance_node_id == source).values(entrance_node_id=target)
    )
    await session.execute(
        update(Feature).where(Feature.access_node_id == source).values(access_node_id=target)
    )

    source_node = await session.get(Node, source)
    target_node = await session.get(Node, target)
    if source_node and target_node and source_node.kind != "junction" and target_node.kind == "junction":
        target_node.kind = source_node.kind
        target_node.name = source_node.name or target_node.name
    await session.flush()
    await session.execute(delete(Node).where(Node.id == source))


async def connect_node(
    session: AsyncSession, campus: Campus, node_id: int, x: float, y: float, user_id: int
) -> int:
    node = await session.get(Node, node_id)
    if node is None or node.campus_id != campus.id:
        raise HTTPException(status_code=404, detail="Junction not found")
    if not (0 <= x <= campus.map_width and 0 <= y <= campus.map_height):
        raise HTTPException(status_code=422, detail="That spot is outside the map area")

    target: int | None = None
    neighbour = await nearest_node(session, campus.id, x, y, SNAP_DISTANCE, exclude=node_id)
    if neighbour is not None:
        target = neighbour.id
    else:
        edge = await nearest_edge(session, campus.id, x, y, SNAP_DISTANCE, exclude_node=node_id)
        if edge is not None:
            target = await split_edge(session, edge, x, y, user_id)
    if target is None:
        raise HTTPException(status_code=422, detail="There is nothing to connect to at that spot")
    await merge_nodes(session, node_id, target, user_id)
    return target


async def prune_nodes(session: AsyncSession, campus_id: int) -> int:
    used = union(
        select(Edge.from_node_id.label("node_id")).where(Edge.deleted_at.is_(None)),
        select(Edge.to_node_id.label("node_id")).where(Edge.deleted_at.is_(None)),
        select(Building.entrance_node_id.label("node_id")).where(
            Building.entrance_node_id.is_not(None), Building.deleted_at.is_(None)
        ),
        select(Feature.access_node_id.label("node_id")).where(
            Feature.access_node_id.is_not(None), Feature.deleted_at.is_(None)
        ),
    ).subquery()
    result = await session.execute(
        delete(Node)
        .where(
            Node.campus_id == campus_id,
            Node.kind.in_(["junction", "waypoint"]),
            Node.id.not_in(select(used.c.node_id)),
        )
        .returning(Node.id)
    )
    return len(result.all())