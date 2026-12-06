from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.network import Edge, Node
from app.services.geo import geojson_out, parse_geojson


async def network_payload(session: AsyncSession, campus_id: int) -> dict[str, Any]:
    node_rows = (
        await session.execute(
            select(Node, geojson_out(Node.geom, 2))
            .where(Node.campus_id == campus_id, Node.is_active.is_(True))
            .order_by(Node.id)
            .execution_options(populate_existing=True)
        )
    ).all()
    edge_rows = (
        await session.execute(
            select(Edge, geojson_out(Edge.geom, 2))
            .where(
                Edge.campus_id == campus_id,
                Edge.deleted_at.is_(None),
                Edge.is_active.is_(True),
            )
            .order_by(Edge.id)
            .execution_options(populate_existing=True)
        )
    ).all()
    return {
        "nodes": [
            {
                "id": node.id,
                "kind": node.kind,
                "name": node.name,
                "point": parse_geojson(point),
            }
            for node, point in node_rows
        ],
        "edges": [
            {
                "id": edge.id,
                "a": edge.from_node_id,
                "b": edge.to_node_id,
                "kind": edge.kind,
                "name": edge.name,
                "path": parse_geojson(path),
                "length": round(edge.length, 2),
                "walkable": edge.pedestrian_ok and not edge.restricted,
                "pedestrian_ok": edge.pedestrian_ok,
                "restricted": edge.restricted,
                "one_way": edge.one_way,
            }
            for edge, path in edge_rows
        ],
    }