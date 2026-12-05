from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.network import Edge, Node
from app.services.geo import geojson_out, parse_geojson

EDGE_AUDIT_SKIP = {"created_at", "updated_at"}


class DisjointSet:
    def __init__(self, items):
        self.parent = {item: item for item in items}
        self.size = {item: 1 for item in self.parent}

    def find(self, item):
        root = item
        while self.parent[root] != root:
            root = self.parent[root]
        while self.parent[item] != root:
            self.parent[item], item = root, self.parent[item]
        return root

    def union(self, a, b):
        root_a, root_b = self.find(a), self.find(b)
        if root_a == root_b:
            return
        if self.size[root_a] < self.size[root_b]:
            root_a, root_b = root_b, root_a
        self.parent[root_b] = root_a
        self.size[root_a] += self.size[root_b]


def node_select():
    count = (
        select(func.count())
        .select_from(Edge)
        .where(
            or_(Edge.from_node_id == Node.id, Edge.to_node_id == Node.id),
            Edge.deleted_at.is_(None),
        )
        .correlate(Node)
        .scalar_subquery()
    )
    return select(Node, geojson_out(Node.geom).label("point_json"), count.label("edge_count"))


def serialize_node(row) -> dict[str, Any]:
    node, point_json, edge_count = row
    return {
        "id": node.id,
        "campus_id": node.campus_id,
        "kind": node.kind,
        "name": node.name,
        "point": parse_geojson(point_json),
        "edge_count": edge_count,
        "is_active": node.is_active,
    }


async def fetch_node(session: AsyncSession, node_id: int) -> dict[str, Any] | None:
    result = await session.execute(
        node_select().where(Node.id == node_id).execution_options(populate_existing=True)
    )
    row = result.one_or_none()
    return serialize_node(row) if row else None


def edge_select():
    return select(Edge, geojson_out(Edge.geom).label("path_json")).where(
        Edge.deleted_at.is_(None)
    )


def serialize_edge(row) -> dict[str, Any]:
    edge, path_json = row
    return {
        "id": edge.id,
        "campus_id": edge.campus_id,
        "from_node_id": edge.from_node_id,
        "to_node_id": edge.to_node_id,
        "kind": edge.kind,
        "name": edge.name,
        "path": parse_geojson(path_json),
        "length": edge.length,
        "pedestrian_ok": edge.pedestrian_ok,
        "restricted": edge.restricted,
        "one_way": edge.one_way,
        "is_active": edge.is_active,
        "created_at": edge.created_at,
        "updated_at": edge.updated_at,
    }


async def fetch_edge(session: AsyncSession, edge_id: int) -> dict[str, Any] | None:
    result = await session.execute(
        edge_select().where(Edge.id == edge_id).execution_options(populate_existing=True)
    )
    row = result.one_or_none()
    return serialize_edge(row) if row else None


def edge_audit_view(data: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in data.items() if key not in EDGE_AUDIT_SKIP}


async def network_health(session: AsyncSession, campus_id: int) -> dict[str, Any]:
    node_rows = (
        await session.execute(
            select(Node.id, Node.kind, Node.name).where(
                Node.campus_id == campus_id, Node.is_active.is_(True)
            )
        )
    ).all()
    edge_rows = (
        await session.execute(
            select(Edge.from_node_id, Edge.to_node_id).where(
                Edge.campus_id == campus_id,
                Edge.deleted_at.is_(None),
                Edge.is_active.is_(True),
                Edge.pedestrian_ok.is_(True),
                Edge.restricted.is_(False),
            )
        )
    ).all()

    sets = DisjointSet(row[0] for row in node_rows)
    degree = dict.fromkeys(sets.parent, 0)
    used = 0
    for a, b in edge_rows:
        if a in degree and b in degree:
            sets.union(a, b)
            degree[a] += 1
            degree[b] += 1
            used += 1

    groups: dict[int, list[int]] = {}
    for node_id in degree:
        groups.setdefault(sets.find(node_id), []).append(node_id)
    largest_root = max(groups, key=lambda root: len(groups[root]), default=None)

    info = {row[0]: row for row in node_rows}
    isolated = [node_id for node_id, value in degree.items() if value == 0]
    detached = [
        node_id
        for root, members in groups.items()
        if root != largest_root
        for node_id in members
        if degree[node_id] > 0
    ]

    def describe(ids: list[int]) -> list[dict[str, Any]]:
        return [{"id": i, "kind": info[i][1], "name": info[i][2]} for i in ids[:50]]

    return {
        "nodes": len(node_rows),
        "walkable_edges": used,
        "components": len(groups),
        "largest_component": len(groups[largest_root]) if largest_root is not None else 0,
        "connected": len(groups) <= 1,
        "isolated_nodes": describe(isolated),
        "detached_nodes": describe(detached),
    }