import math
from dataclasses import dataclass

from app.routing.graph import Point, RouteGraph, polyline_length
from app.routing.search import Path

WALK_SPEED = 1.25
CARDINALS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"]


@dataclass(slots=True)
class Leg:
    coords: list[Point]
    name: str | None
    length: float


def heading(a: Point, b: Point) -> float:
    return (math.degrees(math.atan2(b[0] - a[0], -(b[1] - a[1]))) + 360) % 360


def leg_headings(coords: list[Point]) -> tuple[float, float]:
    moves = [(coords[i], coords[i + 1]) for i in range(len(coords) - 1) if coords[i] != coords[i + 1]]
    if not moves:
        return 0.0, 0.0
    return heading(*moves[0]), heading(*moves[-1])


def cardinal(angle: float) -> str:
    return CARDINALS[int((angle + 22.5) // 45) % 8]


def classify(delta: float) -> str:
    size = abs(delta)
    side = "right" if delta > 0 else "left"
    if size < 20:
        return "continue"
    if size < 55:
        return f"slight_{side}"
    if size < 125:
        return f"turn_{side}"
    if size < 165:
        return f"sharp_{side}"
    return "uturn"


def describe(maneuver: str, street: str | None, angle: float) -> str:
    onto = f" onto {street}" if street else ""
    if maneuver == "depart":
        return f"Head {cardinal(angle)}" + (f" on {street}" if street else "")
    if maneuver == "continue":
        return f"Continue{onto}"
    if maneuver == "uturn":
        return f"Make a U-turn{onto}"
    kind, side = maneuver.split("_")
    if kind == "slight":
        return f"Bear {side}{onto}"
    if kind == "sharp":
        return f"Make a sharp {side}{onto}"
    return f"Turn {side}{onto}"


def build_legs(graph: RouteGraph, path: Path) -> list[Leg]:
    legs: list[Leg] = []
    start = path.start
    if start.edge_id is not None and len(start.coords) > 1:
        legs.append(
            Leg(start.coords, graph.edges[start.edge_id].name, polyline_length(start.coords))
        )
    for edge_id, forward in path.hops:
        edge = graph.edges[edge_id]
        coords = edge.points if forward else list(reversed(edge.points))
        legs.append(Leg(coords, edge.name, edge.length))
    return [leg for leg in legs if leg.length > 1e-9]


def build_route(graph: RouteGraph, path: Path, destination: str) -> dict:
    scale = graph.meters_per_unit
    legs = build_legs(graph, path)

    polyline: list[Point] = []
    starts_at: list[int] = []
    for leg in legs:
        starts_at.append(max(len(polyline) - 1, 0))
        for point in leg.coords:
            if not polyline or polyline[-1] != point:
                polyline.append(point)
    if not polyline:
        polyline.append(path.start.coords[0])

    steps: list[dict] = []
    current: dict | None = None
    for index, leg in enumerate(legs):
        first_heading, _ = leg_headings(leg.coords)
        if index == 0:
            current = {
                "maneuver": "depart",
                "street": leg.name,
                "heading": first_heading,
                "distance": leg.length,
                "at": starts_at[0],
                "point": leg.coords[0],
            }
            continue
        _, previous_end = leg_headings(legs[index - 1].coords)
        delta = ((first_heading - previous_end + 540) % 360) - 180
        maneuver = classify(delta)
        same_street = (leg.name or "") == (legs[index - 1].name or "")
        if maneuver == "continue" and same_street:
            current["distance"] += leg.length
            continue
        steps.append(current)
        current = {
            "maneuver": maneuver,
            "street": leg.name,
            "heading": first_heading,
            "distance": leg.length,
            "at": starts_at[index],
            "point": leg.coords[0],
        }
    if current is not None:
        steps.append(current)

    result = [
        {
            "maneuver": step["maneuver"],
            "text": describe(step["maneuver"], step["street"], step["heading"]),
            "street": step["street"],
            "distance": round(step["distance"] * scale, 1),
            "at": step["at"],
            "point": [round(step["point"][0], 2), round(step["point"][1], 2)],
        }
        for step in steps
    ]
    last = polyline[-1]
    result.append(
        {
            "maneuver": "arrive",
            "text": f"Arrive at {destination}",
            "street": None,
            "distance": 0,
            "at": len(polyline) - 1,
            "point": [round(last[0], 2), round(last[1], 2)],
        }
    )

    total = polyline_length(polyline) * scale
    return {
        "distance": round(total, 1),
        "duration": round(total / WALK_SPEED),
        "polyline": [[round(x, 2), round(y, 2)] for x, y in polyline],
        "steps": result,
    }