import hashlib
import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.campus import Building, Campus, Category, Destination
from app.models.feature import Feature, MapVersion
from app.models.network import Edge, Node
from app.models.user import User
from app.services.geo import geojson_out, parse_geojson
from app.services.network import network_health

CACHE: dict[int, tuple[int, str, bytes]] = {}


def compact(value: Any) -> str:
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False)


async def build_snapshot(
    session: AsyncSession, campus: Campus, version: int
) -> tuple[dict[str, Any], dict[str, Any], list[str]]:
    categories = (await session.execute(select(Category).order_by(Category.id))).scalars().all()

    building_rows = (
        await session.execute(
            select(
                Building,
                geojson_out(Building.footprint, 2),
                geojson_out(Building.label_point, 2),
            )
            .where(
                Building.campus_id == campus.id,
                Building.deleted_at.is_(None),
                Building.is_active.is_(True),
            )
            .order_by(Building.id)
        )
    ).all()

    destination_rows = (
        await session.execute(
            select(Destination)
            .join(Building, Building.id == Destination.building_id)
            .where(
                Building.campus_id == campus.id,
                Building.deleted_at.is_(None),
                Building.is_active.is_(True),
                Destination.deleted_at.is_(None),
                Destination.is_active.is_(True),
            )
            .order_by(Destination.name)
        )
    ).scalars()

    destinations: dict[int, list[dict[str, Any]]] = defaultdict(list)
    destination_count = 0
    for destination in destination_rows:
        destination_count += 1
        destinations[destination.building_id].append(
            {
                "id": destination.id,
                "kind": destination.kind,
                "name": destination.name,
                "aliases": list(destination.aliases or []),
                "floor": destination.floor,
                "description": destination.description,
            }
        )

    node_rows = (
        await session.execute(
            select(Node, geojson_out(Node.geom, 2))
            .where(Node.campus_id == campus.id, Node.is_active.is_(True))
            .order_by(Node.id)
        )
    ).all()

    edge_rows = (
        await session.execute(
            select(Edge, geojson_out(Edge.geom, 2))
            .where(
                Edge.campus_id == campus.id,
                Edge.deleted_at.is_(None),
                Edge.is_active.is_(True),
            )
            .order_by(Edge.id)
        )
    ).all()

    feature_rows = (
        await session.execute(
            select(Feature, geojson_out(Feature.geom, 2))
            .where(
                Feature.campus_id == campus.id,
                Feature.deleted_at.is_(None),
                Feature.is_active.is_(True),
            )
            .order_by(Feature.id)
        )
    ).all()

    snapshot = {
        "version": version,
        "published_at": datetime.now(timezone.utc).isoformat(),
        "campus": {
            "id": campus.id,
            "slug": campus.slug,
            "name": campus.name,
            "width": campus.map_width,
            "height": campus.map_height,
            "georef": campus.georef,
        },
        "categories": [
            {
                "id": category.id,
                "scope": category.scope,
                "slug": category.slug,
                "name": category.name,
                "style": category.style,
            }
            for category in categories
        ],
        "buildings": [
            {
                "id": building.id,
                "code": building.code,
                "name": building.name,
                "category_id": building.category_id,
                "description": building.description,
                "aliases": list(building.aliases or []),
                "footprint": parse_geojson(footprint),
                "label_point": parse_geojson(label),
                "entrance_node_id": building.entrance_node_id,
                "style": building.style,
                "destinations": destinations.get(building.id, []),
            }
            for building, footprint, label in building_rows
        ],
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
        "features": [
            {
                "id": feature.id,
                "layer": feature.layer,
                "name": feature.name,
                "description": feature.description,
                "aliases": list(feature.aliases or []),
                "category_id": feature.category_id,
                "geometry": parse_geojson(geometry),
                "access_node_id": feature.access_node_id,
                "style": feature.style,
                "properties": feature.properties,
                "searchable": feature.is_searchable,
            }
            for feature, geometry in feature_rows
        ],
    }

    stats = {
        "buildings": len(building_rows),
        "destinations": destination_count,
        "nodes": len(node_rows),
        "edges": len(edge_rows),
        "features": len(feature_rows),
    }

    warnings: list[str] = []
    without_entrance = [building.name for building, _, _ in building_rows if building.entrance_node_id is None]
    if without_entrance:
        shown = ", ".join(without_entrance[:5])
        extra = f" and {len(without_entrance) - 5} more" if len(without_entrance) > 5 else ""
        warnings.append(f"{len(without_entrance)} building(s) have no entrance node: {shown}{extra}")

    health = await network_health(session, campus.id)
    if not health["connected"]:
        warnings.append(f"The walkable network has {health['components']} separate parts")
    if health["isolated_nodes"]:
        warnings.append(f"{len(health['isolated_nodes'])} node(s) are not connected to any path")

    return snapshot, stats, warnings


async def publish(
    session: AsyncSession, campus: Campus, user: User, note: str
) -> tuple[MapVersion, list[str]]:
    last = (
        await session.execute(
            select(func.coalesce(func.max(MapVersion.version), 0)).where(
                MapVersion.campus_id == campus.id
            )
        )
    ).scalar_one()
    version = last + 1
    snapshot, stats, warnings = await build_snapshot(session, campus, version)
    payload = compact(snapshot)
    row = MapVersion(
        campus_id=campus.id,
        version=version,
        published_by=user.id,
        note=note,
        etag=hashlib.sha256(payload.encode()).hexdigest()[:32],
        payload=payload,
        stats=stats,
    )
    session.add(row)
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        raise
    await session.refresh(row)
    return row, warnings


async def latest_snapshot(
    session: AsyncSession, campus_id: int
) -> tuple[int, str, bytes] | None:
    row = (
        await session.execute(
            select(MapVersion.id, MapVersion.etag)
            .where(MapVersion.campus_id == campus_id)
            .order_by(MapVersion.id.desc())
            .limit(1)
        )
    ).first()
    if row is None:
        return None
    version_id, etag = row
    cached = CACHE.get(campus_id)
    if cached is not None and cached[0] == version_id:
        return cached
    payload = (
        await session.execute(select(MapVersion.payload).where(MapVersion.id == version_id))
    ).scalar_one()
    entry = (version_id, etag, payload.encode())
    CACHE[campus_id] = entry
    return entry