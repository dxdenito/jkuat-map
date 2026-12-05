import heapq
import math
from dataclasses import dataclass

from app.routing.graph import Point, RouteGraph, Snap, polyline_length


@dataclass(slots=True)
class Start:
    node_id: int
    cost: float
    coords: list[Point]
    edge_id: int | None


@dataclass(slots=True)
class Path:
    cost: float
    start: Start
    hops: list[tuple[int, bool]]


def connectors(graph: RouteGraph, snap: Snap) -> list[Start]:
    edge = graph.edges[snap.edge_id]
    here = (snap.x, snap.y)
    forward = [here, *edge.points[snap.index + 1 :]]
    backward = [here, *reversed(edge.points[: snap.index + 1])]
    starts = [Start(edge.b, polyline_length(forward), forward, edge.id)]
    if not edge.one_way:
        starts.append(Start(edge.a, polyline_length(backward), backward, edge.id))
    return starts


def shortest_path(graph: RouteGraph, starts: list[Start], goal: int) -> Path | None:
    if goal not in graph.nodes:
        return None
    goal_x, goal_y = graph.nodes[goal]

    def estimate(node: int) -> float:
        x, y = graph.nodes[node]
        return math.hypot(goal_x - x, goal_y - y)

    best: dict[int, float] = {}
    came: dict[int, tuple[int, int, bool] | None] = {}
    origin: dict[int, Start] = {}
    heap: list[tuple[float, float, int]] = []

    for start in starts:
        if start.node_id not in graph.nodes:
            continue
        if start.cost < best.get(start.node_id, math.inf):
            best[start.node_id] = start.cost
            came[start.node_id] = None
            origin[start.node_id] = start
            heapq.heappush(heap, (start.cost + estimate(start.node_id), start.cost, start.node_id))

    closed: set[int] = set()
    while heap:
        _, cost, node = heapq.heappop(heap)
        if node in closed or cost > best[node]:
            continue
        if node == goal:
            hops: list[tuple[int, bool]] = []
            cursor = node
            while came[cursor] is not None:
                previous, edge_id, forward = came[cursor]
                hops.append((edge_id, forward))
                cursor = previous
            hops.reverse()
            return Path(cost=cost, start=origin[cursor], hops=hops)
        closed.add(node)
        for edge_id, neighbor, forward in graph.adjacency[node]:
            if neighbor in closed:
                continue
            new_cost = cost + graph.edges[edge_id].length
            if new_cost < best.get(neighbor, math.inf):
                best[neighbor] = new_cost
                came[neighbor] = (node, edge_id, forward)
                heapq.heappush(heap, (new_cost + estimate(neighbor), new_cost, neighbor))
    return None