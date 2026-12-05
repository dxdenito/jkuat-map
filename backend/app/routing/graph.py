import math
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

Point = tuple[float, float]

DEFAULT_METERS_PER_UNIT = 1.5
GRID_CELL = 40.0


def polyline_length(points: list[Point]) -> float:
    total = 0.0
    for i in range(len(points) - 1):
        total += math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1])
    return total


def project(px: float, py: float, ax: float, ay: float, bx: float, by: float):
    dx = bx - ax
    dy = by - ay
    span = dx * dx + dy * dy
    t = 0.0 if span == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / span))
    x = ax + t * dx
    y = ay + t * dy
    return x, y, math.hypot(px - x, py - y)


def ring_cells(cx: int, cy: int, ring: int) -> Iterator[tuple[int, int]]:
    if ring == 0:
        yield cx, cy
        return
    for dx in range(-ring, ring + 1):
        yield cx + dx, cy - ring
        yield cx + dx, cy + ring
    for dy in range(-ring + 1, ring):
        yield cx - ring, cy + dy
        yield cx + ring, cy + dy


@dataclass(slots=True)
class GraphEdge:
    id: int
    a: int
    b: int
    name: str | None
    kind: str
    points: list[Point]
    length: float
    one_way: bool


@dataclass(slots=True)
class Snap:
    edge_id: int
    index: int
    x: float
    y: float
    distance: float


class RouteGraph:
    def __init__(self, meters_per_unit: float):
        self.meters_per_unit = meters_per_unit
        self.nodes: dict[int, Point] = {}
        self.node_names: dict[int, str | None] = {}
        self.edges: dict[int, GraphEdge] = {}
        self.adjacency: dict[int, list[tuple[int, int, bool]]] = {}
        self.grid: dict[tuple[int, int], list[tuple[int, int]]] = {}

    @classmethod
    def from_snapshot(cls, snapshot: dict[str, Any]) -> "RouteGraph":
        georef = (snapshot.get("campus") or {}).get("georef")
        scale = georef.get("meters_per_unit") if isinstance(georef, dict) else None
        valid = isinstance(scale, (int, float)) and scale > 0
        graph = cls(float(scale) if valid else DEFAULT_METERS_PER_UNIT)

        for node in snapshot["nodes"]:
            x, y = node["point"]["coordinates"]
            graph.nodes[node["id"]] = (x, y)
            graph.node_names[node["id"]] = node.get("name")
            graph.adjacency[node["id"]] = []

        for raw in snapshot["edges"]:
            if not raw.get("walkable"):
                continue
            a, b = raw["a"], raw["b"]
            if a not in graph.nodes or b not in graph.nodes:
                continue
            points = [(p[0], p[1]) for p in raw["path"]["coordinates"]]
            edge = GraphEdge(
                id=raw["id"],
                a=a,
                b=b,
                name=raw.get("name"),
                kind=raw.get("kind", "pathway"),
                points=points,
                length=polyline_length(points),
                one_way=bool(raw.get("one_way")),
            )
            graph.edges[edge.id] = edge
            graph.adjacency[a].append((edge.id, b, True))
            if not edge.one_way:
                graph.adjacency[b].append((edge.id, a, False))
            graph.index_edge(edge)
        return graph

    def index_edge(self, edge: GraphEdge) -> None:
        for index in range(len(edge.points) - 1):
            (ax, ay), (bx, by) = edge.points[index], edge.points[index + 1]
            first_x, last_x = int(min(ax, bx) // GRID_CELL), int(max(ax, bx) // GRID_CELL)
            first_y, last_y = int(min(ay, by) // GRID_CELL), int(max(ay, by) // GRID_CELL)
            for cx in range(first_x, last_x + 1):
                for cy in range(first_y, last_y + 1):
                    self.grid.setdefault((cx, cy), []).append((edge.id, index))

    def snap(self, x: float, y: float, max_distance: float) -> Snap | None:
        cx, cy = int(x // GRID_CELL), int(y // GRID_CELL)
        max_ring = int(max_distance // GRID_CELL) + 2
        best: Snap | None = None
        for ring in range(max_ring + 1):
            for key in ring_cells(cx, cy, ring):
                for edge_id, index in self.grid.get(key, ()):
                    points = self.edges[edge_id].points
                    ax, ay = points[index]
                    bx, by = points[index + 1]
                    sx, sy, distance = project(x, y, ax, ay, bx, by)
                    if best is None or distance < best.distance:
                        best = Snap(edge_id, index, sx, sy, distance)
            if best is not None and best.distance <= ring * GRID_CELL:
                break
        if best is None or best.distance > max_distance:
            return None
        return best