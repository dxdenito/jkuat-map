from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.campus import Building, Destination
from app.services.geo import geojson_out, parse_geojson
from app.services.text import destination_search_text

AUDIT_SKIP = {"created_at", "updated_at", "destination_count"}


def building_select():
    count = (
        select(func.count())
        .select_from(Destination)
        .where(Destination.building_id == Building.id, Destination.deleted_at.is_(None))
        .correlate(Building)
        .scalar_subquery()
    )
    return select(
        Building,
        geojson_out(Building.footprint).label("footprint_json"),
        geojson_out(Building.label_point).label("label_json"),
        count.label("destination_count"),
    ).where(Building.deleted_at.is_(None))


def serialize_building(row) -> dict[str, Any]:
    building, footprint_json, label_json, destination_count = row
    return {
        "id": building.id,
        "campus_id": building.campus_id,
        "code": building.code,
        "name": building.name,
        "category_id": building.category_id,
        "description": building.description,
        "aliases": list(building.aliases or []),
        "footprint": parse_geojson(footprint_json),
        "label_point": parse_geojson(label_json),
        "entrance_node_id": building.entrance_node_id,
        "style": building.style,
        "is_active": building.is_active,
        "destination_count": destination_count,
        "created_at": building.created_at,
        "updated_at": building.updated_at,
    }


async def fetch_building(session: AsyncSession, building_id: int) -> dict[str, Any] | None:
    result = await session.execute(
        building_select()
        .where(Building.id == building_id)
        .execution_options(populate_existing=True)
    )
    row = result.one_or_none()
    return serialize_building(row) if row else None


def audit_view(data: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in data.items() if key not in AUDIT_SKIP}


async def refresh_destination_search(session: AsyncSession, building: Building) -> None:
    result = await session.execute(
        select(Destination).where(
            Destination.building_id == building.id, Destination.deleted_at.is_(None)
        )
    )
    for destination in result.scalars():
        destination.search_text = destination_search_text(
            destination.name,
            destination.kind,
            building.name,
            building.code,
            list(destination.aliases or []),
        )