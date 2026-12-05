import pytest

from app.routing.engine import RouteError, find_route
from app.routing.graph import RouteGraph


def edge(a, b, name="Main", via=(), walkable=True, one_way=False):
    return (a, b, name, via, walkable, one_way)


def snapshot(nodes, edges):
    return {
        "campus": {"georef": {"meters_per_unit": 1.0}},
        "nodes": [
            {
                "id": node_id,
                "kind": "junction",
                "name": None,
                "point": {"type": "Point", "coordinates": list(point)},
            }
            for node_id, point in nodes.items()
        ],
        "edges": [
            {
                "id": index,
                "a": a,
                "b": b,
                "kind": "road",
                "name": name,
                "path": {
                    "type": "LineString",
                    "coordinates": [list(nodes[a]), *[list(p) for p in via], list(nodes[b])],
                },
                "length": 0,
                "walkable": walkable,
                "restricted": False,
                "one_way": one_way,
            }
            for index, (a, b, name, via, walkable, one_way) in enumerate(edges, start=1)
        ],
    }


LINE = {1: (0, 0), 2: (100, 0), 3: (200, 0), 4: (100, 150)}


def build(edges, nodes=LINE):
    return RouteGraph.from_snapshot(snapshot(nodes, edges))


def test_prefers_the_shorter_route():
    graph = build([edge(1, 2), edge(2, 3), edge(1, 4, "Long"), edge(4, 3, "Long")])
    route = find_route(graph, 3, from_node=1)
    assert route["distance"] == 200
    assert route["polyline"][0] == [0, 0]
    assert route["polyline"][-1] == [200, 0]


def test_one_way_edges_block_the_reverse_direction():
    graph = build([edge(1, 2, one_way=True)])
    assert find_route(graph, 2, from_node=1)["distance"] == 100
    with pytest.raises(RouteError) as info:
        find_route(graph, 1, from_node=2)
    assert info.value.code == "no_route"


def test_unwalkable_edges_are_ignored():
    graph = build([edge(1, 2), edge(2, 3, walkable=False)])
    with pytest.raises(RouteError) as info:
        find_route(graph, 3, from_node=1)
    assert info.value.code == "no_route"


def test_a_point_snaps_to_the_nearest_path():
    graph = build([edge(1, 2), edge(2, 3)])
    route = find_route(graph, 3, from_point=(50, 12))
    assert route["start"]["point"] == [50, 0]
    assert route["start"]["offset"] == 12
    assert route["distance"] == 150


def test_a_point_far_from_every_path_is_rejected():
    graph = build([edge(1, 2)])
    with pytest.raises(RouteError) as info:
        find_route(graph, 2, from_point=(900, 900))
    assert info.value.code == "off_network"


def test_unknown_destination_is_rejected():
    graph = build([edge(1, 2)])
    with pytest.raises(RouteError) as info:
        find_route(graph, 99, from_node=1)
    assert info.value.code == "unknown_destination"


def test_right_turn_instructions():
    nodes = {1: (0, 0), 2: (100, 0), 3: (100, 100)}
    graph = build([edge(1, 2, "Main Avenue"), edge(2, 3, "Library Road")], nodes)
    route = find_route(graph, 3, from_node=1, destination_name="the library")
    assert [step["maneuver"] for step in route["steps"]] == ["depart", "turn_right", "arrive"]
    assert route["steps"][0]["text"] == "Head east on Main Avenue"
    assert route["steps"][1]["text"] == "Turn right onto Library Road"
    assert route["steps"][-1]["text"] == "Arrive at the library"


def test_left_turn_instructions():
    nodes = {1: (0, 100), 2: (100, 100), 3: (100, 0)}
    graph = build([edge(1, 2, "Main Avenue"), edge(2, 3, "North Road")], nodes)
    route = find_route(graph, 3, from_node=1)
    assert route["steps"][1]["maneuver"] == "turn_left"


def test_straight_stretches_with_one_name_are_merged():
    graph = build([edge(1, 2), edge(2, 3)])
    route = find_route(graph, 3, from_node=1)
    assert [step["maneuver"] for step in route["steps"]] == ["depart", "arrive"]
    assert route["steps"][0]["distance"] == 200