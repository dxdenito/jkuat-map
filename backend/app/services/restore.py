from typing import Any

from fastapi import HTTPException
from sqlalchemy import delete, func, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.campus import Building, Campus, Category, Destination
from app.models.feature import Feature
from app.models.network import Edge, Node
from app.services.geo import geom_expr
from app.services.map_access import check_geometry
from app.services.publish import build_snapshot
from app.services.restore_plan import KEYS, canon, plan
from app.services.text import (
    building_search_text,
    destination_search_text,
    feature_search_text,
)

GEOMETRY_FIELDS = {
    "buildings": "footprint",
    "features": "geometry",
    "nodes": "point",
    "edges": "path",
}


def check_owner(row: Any, campus: Campus) -> None:
    if row is not None and row.campus_id != campus.id:
        raise HTTPException(status_code=409, detail="An item belongs to a different campus")


async def existing_id(session: AsyncSession, model: Any, value: int | None) -> int | None:
    if value is None:
        return None
    return value if await session.get(model, value) is not None else None


async def upsert_node(session: AsyncSession, campus: Campus, state: dict[str, Any]) -> None:
    node = await session.get(Node, state["id"])
    check_owner(node, campus)
    if node is None:
        node = Node(id=state["id"], campus_id=campus.id)
        session.add(node)
    node.kind = state["kind"]
    node.name = state["name"]
    node.geom = geom_expr(state["point"])
    node.is_active = True
    await session.flush()


async def upsert_building(
    session: AsyncSession, campus: Campus, state: dict[str, Any], user_id: int
) -> None:
    building = await session.get(Building, state["id"])
    check_owner(building, campus)
    footprint = geom_expr(state["footprint"])
    label = (
        geom_expr(state["label_point"])
        if state.get("label_point")
        else func.ST_PointOnSurface(footprint)
    )
    restored_at = building.deleted_at if building is not None else None
    if building is None:
        building = Building(id=state["id"], campus_id=campus.id, created_by_id=user_id)
        session.add(building)
    building.code = state["code"]
    building.name = state["name"]
    building.category_id = await existing_id(session, Category, state["category_id"])
    building.description = state.get("description") or ""
    building.aliases = state["aliases"]
    building.footprint = footprint
    building.label_point = label
    building.entrance_node_id = await existing_id(session, Node, state["entrance_node_id"])
    building.style = state["style"]
    building.search_text = building_search_text(state["name"], state["code"], state["aliases"])
    building.is_active = True
    building.deleted_at = None
    building.updated_by_id = user_id
    try:
        await session.flush()
    except IntegrityError:
        raise HTTPException(
            status_code=409, detail="A building code from the history is already in use"
        )
    if restored_at is not None:
        await session.execute(
            update(Destination)
            .where(Destination.building_id == building.id, Destination.deleted_at == restored_at)
            .values(deleted_at=None, is_active=True)
        )


async def upsert_feature(
    session: AsyncSession, campus: Campus, state: dict[str, Any], user_id: int
) -> None:
    feature = await session.get(Feature, state["id"])
    check_owner(feature, campus)
    if feature is None:
        feature = Feature(id=state["id"], campus_id=campus.id, created_by_id=user_id)
        session.add(feature)
    feature.layer = state["layer"]
    feature.name = state["name"]
    if state.get("description") is not None:
        feature.description = state["description"]
    feature.aliases = state["aliases"]
    feature.category_id = await existing_id(session, Category, state["category_id"])
    feature.geom = geom_expr(state["geometry"])
    feature.access_node_id = await existing_id(session, Node, state["access_node_id"])
    feature.style = state["style"]
    feature.properties = state["properties"]
    feature.is_searchable = bool(state["searchable"]) and bool(state["name"])
    feature.search_text = feature_search_text(state["name"], state["layer"], state["aliases"])
    feature.is_active = True
    feature.deleted_at = None
    feature.updated_by_id = user_id
    await session.flush()


async def upsert_edge(
    session: AsyncSession, campus: Campus, state: dict[str, Any], user_id: int
) -> None:
    for node_id in (state["a"], state["b"]):
        if await session.get(Node, node_id) is None:
            raise HTTPException(
                status_code=409, detail="A junction needed by the history no longer exists"
            )
    edge = await session.get(Edge, state["id"])
    check_owner(edge, campus)
    line = geom_expr(state["path"])
    if edge is None:
        edge = Edge(id=state["id"], campus_id=campus.id, created_by_id=user_id)
        session.add(edge)
    edge.from_node_id = state["a"]
    edge.to_node_id = state["b"]
    edge.kind = state["kind"]
    edge.name = state["name"]
    edge.geom = line
    edge.length = func.ST_Length(line)
    edge.pedestrian_ok = state.get("pedestrian_ok", True)
    edge.restricted = bool(state["restricted"])
    edge.one_way = bool(state["one_way"])
    edge.is_active = True
    edge.deleted_at = None
    edge.updated_by_id = user_id
    await session.flush()


async def reconcile_destinations(
    session: AsyncSession,
    current_buildings: list[dict[str, Any]],
    target: dict[int, list[dict[str, Any]]],
) -> int:
    def key(item: dict[str, Any]) -> str:
        return canon(
            [
                item["kind"],
                item["name"],
                item["aliases"],
                item.get("floor"),
                item.get("description") or "",
            ]
        )

    current_map = {
        item["id"]: item for building in current_buildings for item in building["destinations"]
    }
    wanted: dict[int, tuple[int, dict[str, Any]]] = {}
    for building_id, items in target.items():
        for item in items:
            wanted[item["id"]] = (building_id, item)

    changed = 0
    for destination_id, (building_id, state) in wanted.items():
        before = current_map.get(destination_id)
        if before is not None and key(before) == key(state):
            continue
        building = await session.get(Building, building_id)
        if building is None or building.deleted_at is not None:
            continue
        search_text = destination_search_text(
            state["name"], state["kind"], building.name, building.code, state["aliases"]
        )
        row = await session.get(Destination, destination_id)
        if row is None:
            row = Destination(id=destination_id, building_id=building_id)
            session.add(row)
        row.building_id = building_id
        row.kind = state["kind"]
        row.name = state["name"]
        row.aliases = state["aliases"]
        row.description = state.get("description") or ""
        row.floor = state.get("floor")
        row.search_text = search_text
        row.is_active = True
        row.deleted_at = None
        changed += 1

    removed = [destination_id for destination_id in current_map if destination_id not in wanted]
    if removed:
        await session.execute(
            update(Destination)
            .where(Destination.id.in_(removed), Destination.deleted_at.is_(None))
            .values(deleted_at=func.now(), is_active=False)
        )
    await session.flush()
    return changed + len(removed)


async def restore_working_copy(
    session: AsyncSession,
    campus: Campus,
    target: dict[str, list[dict[str, Any]]],
    user_id: int,
    validate: bool,
    destinations: dict[int, list[dict[str, Any]]] | None = None,
) -> dict[str, int]:
    current, _, _ = await build_snapshot(session, campus, 0)
    plans = {name: plan(current[name], target[name], KEYS[name]) for name in KEYS}

    if validate:
        for name, field in GEOMETRY_FIELDS.items():
            for item in plans[name][0]:
                await check_geometry(session, item[field], campus)
                if name == "buildings" and item.get("label_point"):
                    await check_geometry(session, item["label_point"], campus)

    for item in plans["nodes"][0]:
        await upsert_node(session, campus, item)
    for item in plans["buildings"][0]:
        await upsert_building(session, campus, item, user_id)
    for item in plans["features"][0]:
        await upsert_feature(session, campus, item, user_id)
    for item in plans["edges"][0]:
        await upsert_edge(session, campus, item, user_id)

    removed_edges, removed_buildings = plans["edges"][1], plans["buildings"][1]
    removed_features, removed_nodes = plans["features"][1], plans["nodes"][1]

    if removed_edges:
        await session.execute(
            update(Edge)
            .where(Edge.id.in_(removed_edges), Edge.campus_id == campus.id)
            .values(deleted_at=func.now(), is_active=False)
        )
    if removed_buildings:
        await session.execute(
            update(Building)
            .where(
                Building.id.in_(removed_buildings),
                Building.campus_id == campus.id,
                Building.deleted_at.is_(None),
            )
            .values(deleted_at=func.now(), is_active=False)
        )
        await session.execute(
            update(Destination)
            .where(Destination.building_id.in_(removed_buildings), Destination.deleted_at.is_(None))
            .values(deleted_at=func.now(), is_active=False)
        )
    if removed_features:
        await session.execute(
            update(Feature)
            .where(
                Feature.id.in_(removed_features),
                Feature.campus_id == campus.id,
                Feature.deleted_at.is_(None),
            )
            .values(deleted_at=func.now(), is_active=False)
        )
    if removed_nodes:
        await session.flush()
        await session.execute(
            delete(Node).where(Node.id.in_(removed_nodes), Node.campus_id == campus.id)
        )

    summary = {
        f"{name}_{kind}": len(plans[name][index])
        for name in KEYS
        for index, kind in ((0, "changed"), (1, "removed"))
    }
    if destinations is not None:
        summary["destinations_changed"] = await reconcile_destinations(
            session, current["buildings"], destinations
        )
    await session.flush()
    return summary