from app.routing.graph import Point, RouteGraph
from app.routing.search import Start, connectors, shortest_path
from app.routing.steps import build_route

DEFAULT_MAX_SNAP = 80.0


class RouteError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def find_route(
    graph: RouteGraph,
    goal_node: int,
    from_node: int | None = None,
    from_point: Point | None = None,
    max_snap: float = DEFAULT_MAX_SNAP,
    destination_name: str | None = None,
) -> dict:
    if goal_node not in graph.nodes:
        raise RouteError("unknown_destination", "That destination is not on the walkable map")

    scale = graph.meters_per_unit
    if from_node is not None:
        if from_node not in graph.nodes:
            raise RouteError("unknown_start", "That starting point is not on the walkable map")
        point = graph.nodes[from_node]
        starts = [Start(from_node, 0.0, [point], None)]
        origin = {"mode": "node", "node_id": from_node, "point": point, "offset": 0.0}
    elif from_point is not None:
        snap = graph.snap(from_point[0], from_point[1], max_snap)
        if snap is None:
            raise RouteError(
                "off_network",
                "You seem to be away from the campus paths. Pick your starting point on the map.",
            )
        starts = connectors(graph, snap)
        origin = {
            "mode": "point",
            "node_id": None,
            "point": (snap.x, snap.y),
            "offset": snap.distance * scale,
        }
    else:
        raise RouteError("missing_start", "A starting point is required")

    path = shortest_path(graph, starts, goal_node)
    if path is None:
        raise RouteError("no_route", "No walkable route was found between these two places")

    name = destination_name or graph.node_names.get(goal_node) or "your destination"
    route = build_route(graph, path, name)
    route["start"] = {
        "mode": origin["mode"],
        "node_id": origin["node_id"],
        "point": [round(origin["point"][0], 2), round(origin["point"][1], 2)],
        "offset": round(origin["offset"], 1),
    }
    goal = graph.nodes[goal_node]
    route["destination"] = {"node_id": goal_node, "point": [round(goal[0], 2), round(goal[1], 2)]}
    return route