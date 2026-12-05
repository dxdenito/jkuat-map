import json
from collections.abc import Iterator
from typing import Any

from sqlalchemy import Text, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession


def geom_expr(geojson: dict[str, Any]):
    return func.ST_SetSRID(func.ST_GeomFromGeoJSON(cast(json.dumps(geojson), Text)), 0)


def geojson_out(column, digits: int = 3):
    return func.ST_AsGeoJSON(column, digits)


def parse_geojson(value: Any) -> dict | None:
    if value is None:
        return None
    if isinstance(value, dict):
        return value
    return json.loads(value)


def flat_positions(geojson: dict[str, Any]) -> Iterator[tuple[float, float]]:
    coordinates = geojson["coordinates"]
    kind = geojson["type"]
    if kind == "Point":
        yield coordinates[0], coordinates[1]
    elif kind == "LineString":
        for x, y in coordinates:
            yield x, y
    else:
        for ring in coordinates:
            for x, y in ring:
                yield x, y


def within_bounds(geojson: dict[str, Any], width: float, height: float) -> bool:
    return all(0 <= x <= width and 0 <= y <= height for x, y in flat_positions(geojson))


async def invalid_reason(session: AsyncSession, geojson: dict[str, Any]) -> str | None:
    expr = geom_expr(geojson)
    result = await session.execute(select(func.ST_IsValid(expr), func.ST_IsValidReason(expr)))
    valid, reason = result.one()
    return None if valid else str(reason)