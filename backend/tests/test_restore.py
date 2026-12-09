from app.services.restore_plan import KEYS, plan


def building(identifier, name="Block", left=0):
    return {
        "id": identifier,
        "code": f"B{identifier}",
        "name": name,
        "category_id": None,
        "description": "",
        "aliases": [],
        "footprint": {
            "type": "Polygon",
            "coordinates": [[[left, 0], [10, 0], [10, 10], [left, 10], [left, 0]]],
        },
        "entrance_node_id": None,
        "style": {},
    }


def node(identifier, kind="junction", x=0):
    return {
        "id": identifier,
        "kind": kind,
        "name": None,
        "point": {"type": "Point", "coordinates": [x, 5]},
    }


def test_identical_geometry_with_different_number_types_is_unchanged():
    changed, removed = plan([building(1, left=0)], [building(1, left=0.0)], KEYS["buildings"])
    assert changed == []
    assert removed == []


def test_a_moved_building_is_reported():
    changed, removed = plan([building(1, left=0)], [building(1, left=2)], KEYS["buildings"])
    assert [item["id"] for item in changed] == [1]
    assert removed == []


def test_missing_items_are_removed_and_new_ones_added():
    changed, removed = plan(
        [building(1), building(2)], [building(2), building(3)], KEYS["buildings"]
    )
    assert [item["id"] for item in changed] == [3]
    assert removed == [1]


def test_tiny_differences_are_ignored():
    changed, _ = plan([building(1, left=0.001)], [building(1, left=0.004)], KEYS["buildings"])
    assert changed == []


def test_a_changed_node_kind_is_reported():
    changed, _ = plan([node(1)], [node(1, kind="gate")], KEYS["nodes"])
    assert [item["id"] for item in changed] == [1]