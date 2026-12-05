from typing import Any

from sqlalchemy import and_, desc, func, literal, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.campus import Building, Destination
from app.models.feature import Feature
from app.models.network import Node
from app.services.text import normalize

BIAS = {"destination": 0.03, "building": 0.02, "feature": 0.01, "gate": 0.0}


def matches(column, needle: str, tokens: list[str]):
    contains_all = and_(*[column.contains(token, autoescape=True) for token in tokens])
    fuzzy = literal(needle).op("<%")(column)
    return or_(contains_all, fuzzy)


async def search(
    session: AsyncSession, campus_id: int, query: str, limit: int
) -> list[dict[str, Any]]:
    needle = normalize(query)
    if len(needle) < 2:
        return []
    tokens = needle.split()[:6]
    results: list[dict[str, Any]] = []

    destination_score = func.word_similarity(needle, Destination.search_text)
    rows = await session.execute(
        select(
            Destination.id,
            Destination.name,
            Destination.kind,
            Destination.floor,
            Building.id,
            Building.name,
            Building.code,
            Building.entrance_node_id,
            destination_score.label("score"),
        )
        .join(Building, Building.id == Destination.building_id)
        .where(
            Building.campus_id == campus_id,
            Building.deleted_at.is_(None),
            Building.is_active.is_(True),
            Destination.deleted_at.is_(None),
            Destination.is_active.is_(True),
            matches(Destination.search_text, needle, tokens),
        )
        .order_by(desc("score"), Destination.name)
        .limit(limit)
    )
    for dest_id, name, kind, floor, b_id, b_name, b_code, entrance, score in rows.all():
        results.append(
            {
                "type": "destination",
                "id": dest_id,
                "name": name,
                "kind": kind,
                "floor": floor,
                "building_id": b_id,
                "building_name": b_name,
                "building_code": b_code,
                "target_node_id": entrance,
                "score": float(score) + BIAS["destination"],
            }
        )

    building_score = func.word_similarity(needle, Building.search_text)
    rows = await session.execute(
        select(
            Building.id,
            Building.name,
            Building.code,
            Building.entrance_node_id,
            building_score.label("score"),
        )
        .where(
            Building.campus_id == campus_id,
            Building.deleted_at.is_(None),
            Building.is_active.is_(True),
            matches(Building.search_text, needle, tokens),
        )
        .order_by(desc("score"), Building.name)
        .limit(limit)
    )
    for b_id, name, code, entrance, score in rows.all():
        results.append(
            {
                "type": "building",
                "id": b_id,
                "name": name,
                "building_id": b_id,
                "building_name": name,
                "building_code": code,
                "target_node_id": entrance,
                "score": float(score) + BIAS["building"],
            }
        )

    feature_score = func.word_similarity(needle, Feature.search_text)
    rows = await session.execute(
        select(
            Feature.id,
            Feature.name,
            Feature.layer,
            Feature.access_node_id,
            feature_score.label("score"),
        )
        .where(
            Feature.campus_id == campus_id,
            Feature.deleted_at.is_(None),
            Feature.is_active.is_(True),
            Feature.is_searchable.is_(True),
            matches(Feature.search_text, needle, tokens),
        )
        .order_by(desc("score"), Feature.name)
        .limit(limit)
    )
    for f_id, name, layer, access, score in rows.all():
        results.append(
            {
                "type": "feature",
                "id": f_id,
                "name": name,
                "layer": layer,
                "target_node_id": access,
                "score": float(score) + BIAS["feature"],
            }
        )

    gate_name = func.lower(Node.name)
    rows = await session.execute(
        select(Node.id, Node.name, func.word_similarity(needle, gate_name).label("score"))
        .where(
            Node.campus_id == campus_id,
            Node.kind == "gate",
            Node.is_active.is_(True),
            Node.name.is_not(None),
            matches(gate_name, needle, tokens),
        )
        .order_by(desc("score"), Node.name)
        .limit(limit)
    )
    for n_id, name, score in rows.all():
        results.append(
            {
                "type": "gate",
                "id": n_id,
                "name": name,
                "target_node_id": n_id,
                "score": float(score) + BIAS["gate"],
            }
        )

    results.sort(key=lambda item: (-item["score"], item["name"]))
    for item in results:
        item["score"] = round(item["score"], 3)
    return results[:limit]