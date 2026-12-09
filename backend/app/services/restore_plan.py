import json
from typing import Any


def rounded(value: Any) -> Any:
    if value is None or isinstance(value, (bool, str)):
        return value
    if isinstance(value, (int, float)):
        return round(float(value), 2)
    if isinstance(value, (list, tuple)):
        return [rounded(item) for item in value]
    if isinstance(value, dict):
        return {key: rounded(item) for key, item in value.items()}
    return value


def canon(value: Any) -> str:
    return json.dumps(rounded(value), sort_keys=True, separators=(",", ":"))


def building_key(item: dict[str, Any]) -> str:
    return canon(
        [
            item["code"],
            item["name"],
            item["category_id"],
            item.get("description") or "",
            item["aliases"],
            item["footprint"],
            item["entrance_node_id"],
            item["style"],
        ]
    )


def feature_key(item: dict[str, Any]) -> str:
    return canon(
        [
            item["layer"],
            item["name"],
            item["aliases"],
            item["category_id"],
            item["geometry"],
            item["access_node_id"],
            item["style"],
            item["properties"],
            bool(item["searchable"]),
            item.get("description") or "",
        ]
    )


def node_key(item: dict[str, Any]) -> str:
    return canon([item["kind"], item["name"], item["point"]])


def edge_key(item: dict[str, Any]) -> str:
    return canon(
        [
            item["a"],
            item["b"],
            item["kind"],
            item["name"],
            item["path"],
            item.get("pedestrian_ok", True),
            bool(item["restricted"]),
            bool(item["one_way"]),
        ]
    )


KEYS = {
    "buildings": building_key,
    "features": feature_key,
    "nodes": node_key,
    "edges": edge_key,
}


def plan(current: list[dict[str, Any]], target: list[dict[str, Any]], key) -> tuple[list[dict[str, Any]], list[int]]:
    existing = {item["id"]: key(item) for item in current}
    wanted = {item["id"] for item in target}
    changed = [item for item in target if existing.get(item["id"]) != key(item)]
    removed = [item_id for item_id in existing if item_id not in wanted]
    return changed, removed