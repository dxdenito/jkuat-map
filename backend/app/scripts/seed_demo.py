import asyncio

from sqlalchemy import func, select

from app.core.db import SessionLocal, engine
from app.models.campus import Building, Campus, Category, Destination
from app.models.feature import Feature
from app.models.network import Edge, Node
from app.services.geo import geom_expr
from app.services.text import building_search_text, destination_search_text, feature_search_text


def point(x, y):
    return {"type": "Point", "coordinates": [x, y]}


def line(points):
    return {"type": "LineString", "coordinates": [list(p) for p in points]}


def rect(x1, y1, x2, y2):
    return {
        "type": "Polygon",
        "coordinates": [[[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]]],
    }


def polygon(points):
    ring = [list(p) for p in points]
    ring.append(list(points[0]))
    return {"type": "Polygon", "coordinates": [ring]}


NODES = {
    "G1": (70, 500, "gate", "West Gate"),
    "J1": (260, 500, "junction", None),
    "T1": (380, 500, "junction", None),
    "J2": (500, 500, "junction", None),
    "T2": (620, 500, "junction", None),
    "J3": (740, 500, "junction", None),
    "T7": (830, 500, "junction", None),
    "G2": (930, 500, "gate", "East Gate"),
    "J4": (260, 250, "junction", None),
    "T3": (380, 250, "junction", None),
    "J5": (500, 250, "junction", None),
    "T4": (620, 250, "junction", None),
    "J6": (740, 250, "junction", None),
    "J7": (260, 750, "junction", None),
    "T5": (380, 750, "junction", None),
    "J8": (500, 750, "junction", None),
    "T6": (620, 750, "junction", None),
    "J9": (740, 750, "junction", None),
    "G3": (500, 915, "gate", "South Gate"),
}

EDGES = [
    ("G1", "J1", "road", "Main Avenue", None),
    ("J1", "T1", "road", "Main Avenue", None),
    ("T1", "J2", "road", "Main Avenue", None),
    ("J2", "T2", "road", "Main Avenue", None),
    ("T2", "J3", "road", "Main Avenue", None),
    ("J3", "T7", "road", "Main Avenue", None),
    ("T7", "G2", "road", "Main Avenue", None),
    ("J4", "T3", "road", "North Road", None),
    ("T3", "J5", "road", "North Road", None),
    ("J5", "T4", "road", "North Road", None),
    ("T4", "J6", "road", "North Road", None),
    ("J7", "T5", "road", "South Road", None),
    ("T5", "J8", "road", "South Road", None),
    ("J8", "T6", "road", "South Road", None),
    ("T6", "J9", "road", "South Road", None),
    ("J1", "J4", "road", "West Road", None),
    ("J1", "J7", "road", "West Road", None),
    ("J2", "J5", "road", "Central Road", [(515, 420), (485, 330)]),
    ("J2", "J8", "road", "Central Road", None),
    ("J8", "G3", "road", "South Gate Road", None),
    ("J3", "J6", "road", "East Road", [(756, 420), (728, 330)]),
    ("J3", "J9", "road", "East Road", None),
]

BUILDINGS = [
    ("ADMIN", "Administration Block", "administrative", (320, 300, 440, 345), (380, 278), "T3",
     ["Admin", "Main Administration"], "University administration offices"),
    ("SCI", "School of Science", "academic", (330, 410, 410, 455), (375, 480), "T1",
     ["Science Complex"], "Lecture rooms and offices for the sciences"),
    ("LIB", "Main Library", "library", (570, 300, 660, 350), (615, 282), "T4",
     ["Library"], "The main university library"),
    ("ENG", "School of Engineering", "academic", (550, 405, 650, 455), (620, 480), "T2",
     ["Engineering Block"], "Engineering lecture rooms and laboratories"),
    ("HOSTEL", "Mwangaza Hostel", "hostel", (310, 560, 420, 620), (372, 538), "T1",
     ["Mwangaza"], "Student residence"),
    ("HEALTH", "University Clinic", "health", (320, 670, 400, 715), (362, 735), "T5",
     ["Health Centre", "Hospital"], "Campus health services"),
    ("STUDENT", "Student Centre", "commercial", (560, 560, 660, 610), (612, 538), "T2",
     ["Students Centre"], "Student services and shops"),
    ("LABS", "Science Laboratories", "laboratory", (550, 665, 650, 715), (618, 733), "T6",
     ["Labs"], "Teaching laboratories"),
    ("WORKSHOP", "Technology Workshop", "workshop", (790, 380, 870, 430), (830, 452), "T7",
     ["Mechanical Workshop"], "Practical workshops"),
    ("CHAPEL", "University Chapel", "worship", (790, 560, 850, 610), (820, 540), "T7",
     ["Chapel"], "Place of worship"),
]

DESTINATIONS = {
    "ADMIN": [
        ("office", "Vice Chancellor's Office", ["VC", "VC office"], "2nd floor"),
        ("office", "Deputy Vice Chancellor's Office", ["DVC"], "2nd floor"),
        ("office", "Registrar's Office", ["Registrar"], "1st floor"),
        ("office", "Human Resource Office", ["HR", "Personnel"], "Ground floor"),
        ("office", "Finance Office", ["Bursar", "Fees office"], "Ground floor"),
    ],
    "SCI": [
        ("school", "School of Science", ["SCI"], None),
        ("department", "Department of Chemistry", ["Chemistry"], "1st floor"),
        ("laboratory", "Physics Laboratory", ["Physics Lab"], "Ground floor"),
    ],
    "ENG": [
        ("school", "School of Engineering", ["Engineering"], None),
        ("department", "Department of Civil Engineering", ["Civil"], "2nd floor"),
        ("laboratory", "Computer Laboratory", ["Computer Lab", "ICT Lab"], "Ground floor"),
    ],
    "LIB": [
        ("library", "Main Library", ["Library", "Reading Room"], "Ground floor"),
        ("office", "Library Help Desk", [], "Ground floor"),
    ],
    "HOSTEL": [("office", "Warden's Office", ["Hostel warden"], "Ground floor")],
    "HEALTH": [
        ("office", "Clinic Reception", ["Health reception"], "Ground floor"),
        ("office", "University Pharmacy", ["Pharmacy"], "Ground floor"),
    ],
    "STUDENT": [
        ("office", "Dean of Students' Office", ["Dean of Students"], "1st floor"),
        ("office", "Student Welfare Office", ["Welfare"], "Ground floor"),
    ],
    "LABS": [("laboratory", "Biochemistry Laboratory", ["Biochem Lab"], "Ground floor")],
    "WORKSHOP": [("laboratory", "Mechanical Workshop", ["Mech workshop"], "Ground floor")],
}

BOUNDARY = [
    (60, 120), (250, 60), (520, 80), (800, 60), (940, 160), (960, 420), (945, 600),
    (960, 800), (860, 920), (640, 950), (420, 935), (200, 950), (80, 860), (40, 640), (50, 400),
]

FEATURES = [
    ("boundary", "", polygon(BOUNDARY), None, [], False),
    ("garden", "Central Garden", polygon([(110, 150), (230, 140), (240, 215), (120, 230)]), None, [], False),
    ("garden", "Arboretum", polygon([(780, 100), (900, 120), (890, 210), (790, 200)]), None, [], False),
    ("garden", "Chania Park", polygon([(120, 800), (220, 780), (240, 860), (130, 880)]), None, [], False),
    ("sports", "Football Pitch", rect(780, 640, 900, 720), "J9", ["Soccer pitch"], True),
    ("sports", "Tennis Courts", rect(560, 790, 660, 850), "T6", ["Tennis"], True),
    ("swimming_pool", "Swimming Pool", rect(790, 770, 850, 815), "J9", ["Pool"], True),
    ("water", "Campus Dam", polygon([(830, 850), (900, 840), (915, 895), (845, 905)]), None, [], False),
    ("parking", "Main Parking", rect(110, 540, 200, 620), "G1", ["Car park"], True),
    ("cafeteria", "Main Cafeteria", point(690, 590), "T2", ["Canteen"], True),
    ("bus_stop", "West Gate Bus Stop", point(120, 480), "G1", ["Bus stage"], True),
    ("landmark", "Clock Tower", point(470, 470), "J2", ["Clock"], True),
]

TREES = [
    (150, 170), (180, 200), (210, 165), (820, 140), (850, 170), (870, 150),
    (150, 820), (190, 850), (170, 800), (290, 290), (290, 320), (292, 380),
    (295, 440), (300, 470), (450, 300), (460, 330), (430, 420), (440, 450),
    (535, 300), (540, 340), (530, 390), (680, 310), (690, 350), (680, 420),
    (690, 450), (540, 470), (700, 380), (290, 540), (295, 600), (300, 650),
    (440, 570), (445, 610), (430, 650), (300, 700), (440, 700), (450, 720),
    (535, 560), (540, 620), (530, 700), (680, 640), (690, 690), (670, 720),
    (545, 725), (770, 330), (900, 330), (880, 460), (780, 450), (910, 380),
    (900, 440), (770, 580), (880, 600), (870, 540), (780, 540),
]


async def main() -> None:
    async with SessionLocal() as session:
        campus = (
            await session.execute(select(Campus).where(Campus.is_default.is_(True)))
        ).scalar_one_or_none()
        if campus is None:
            print("No default campus found")
            return

        existing = (
            await session.execute(select(func.count()).select_from(Building))
        ).scalar_one() + (
            await session.execute(select(func.count()).select_from(Node))
        ).scalar_one()
        if existing:
            print("Map data already exists. Wipe it first (see the TRUNCATE command), then rerun.")
            return

        categories = {
            (scope, slug): category_id
            for category_id, scope, slug in (
                await session.execute(select(Category.id, Category.scope, Category.slug))
            ).all()
        }
        if not categories:
            print("No categories found. Run: python -m app.scripts.seed_categories")
            return

        nodes: dict[str, Node] = {}
        coords: dict[str, tuple[int, int]] = {}

        def add_node(key, x, y, kind, name):
            node = Node(campus_id=campus.id, kind=kind, name=name, geom=geom_expr(point(x, y)))
            session.add(node)
            nodes[key] = node
            coords[key] = (x, y)

        for key, (x, y, kind, name) in NODES.items():
            add_node(key, x, y, kind, name)

        for code, _, _, _, (ex, ey), _, _, _ in BUILDINGS:
            add_node(f"E_{code}", ex, ey, "entrance", None)
        await session.flush()

        def add_edge(a, b, kind, name, via):
            path = line([coords[a], *(via or []), coords[b]])
            session.add(
                Edge(
                    campus_id=campus.id,
                    from_node_id=nodes[a].id,
                    to_node_id=nodes[b].id,
                    kind=kind,
                    name=name,
                    geom=geom_expr(path),
                    length=func.ST_Length(geom_expr(path)),
                )
            )

        for a, b, kind, name, via in EDGES:
            add_edge(a, b, kind, name, via)

        buildings: dict[str, Building] = {}
        for code, name, category, (x1, y1, x2, y2), _, tap, aliases, description in BUILDINGS:
            add_edge(f"E_{code}", tap, "pathway", None, None)
            footprint = rect(x1, y1, x2, y2)
            building = Building(
                campus_id=campus.id,
                code=code,
                name=name,
                category_id=categories.get(("building", category)),
                description=description,
                aliases=aliases,
                footprint=geom_expr(footprint),
                label_point=func.ST_PointOnSurface(geom_expr(footprint)),
                entrance_node_id=nodes[f"E_{code}"].id,
                search_text=building_search_text(name, code, aliases),
            )
            session.add(building)
            buildings[code] = building
        await session.flush()

        destination_total = 0
        for code, items in DESTINATIONS.items():
            building = buildings[code]
            for kind, name, aliases, floor in items:
                destination_total += 1
                session.add(
                    Destination(
                        building_id=building.id,
                        kind=kind,
                        name=name,
                        aliases=aliases,
                        floor=floor,
                        search_text=destination_search_text(
                            name, kind, building.name, building.code, aliases
                        ),
                    )
                )

        for layer, name, geometry, access, aliases, searchable in FEATURES:
            session.add(
                Feature(
                    campus_id=campus.id,
                    category_id=categories.get(("feature", layer)),
                    layer=layer,
                    name=name,
                    aliases=aliases,
                    geom=geom_expr(geometry),
                    access_node_id=nodes[access].id if access else None,
                    search_text=feature_search_text(name, layer, aliases),
                    is_searchable=searchable,
                )
            )

        for index, (x, y) in enumerate(TREES):
            session.add(
                Feature(
                    campus_id=campus.id,
                    layer="tree",
                    geom=geom_expr(point(x, y)),
                    style={"radius": (8, 10, 12)[index % 3]},
                )
            )

        await session.commit()
        print(
            f"Seeded {len(nodes)} nodes, {len(EDGES) + len(BUILDINGS)} edges, "
            f"{len(BUILDINGS)} buildings, {destination_total} destinations, "
            f"{len(FEATURES) + len(TREES)} features"
        )
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())