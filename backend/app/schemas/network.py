from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.schemas.common import Name120
from app.schemas.geometry import LineStringGeometry, PointGeometry

NodeKind = Literal["junction", "gate", "entrance", "waypoint"]
EdgeKind = Literal["road", "pathway"]


class NodeIn(BaseModel):
    campus_id: int | None = None
    kind: NodeKind = "junction"
    name: Name120 | None = None
    point: PointGeometry


class NodeUpdate(BaseModel):
    kind: NodeKind | None = None
    name: Name120 | None = None
    point: PointGeometry | None = None
    is_active: bool | None = None


class NodeOut(BaseModel):
    id: int
    campus_id: int
    kind: str
    name: str | None
    point: dict
    edge_count: int
    is_active: bool


class EdgeIn(BaseModel):
    from_node_id: int
    to_node_id: int
    kind: EdgeKind = "pathway"
    name: Name120 | None = None
    path: LineStringGeometry | None = None
    pedestrian_ok: bool = True
    restricted: bool = False
    one_way: bool = False
    is_active: bool = True


class EdgeUpdate(BaseModel):
    kind: EdgeKind | None = None
    name: Name120 | None = None
    path: LineStringGeometry | None = None
    pedestrian_ok: bool | None = None
    restricted: bool | None = None
    one_way: bool | None = None
    is_active: bool | None = None


class EdgeOut(BaseModel):
    id: int
    campus_id: int
    from_node_id: int
    to_node_id: int
    kind: str
    name: str | None
    path: dict
    length: float
    pedestrian_ok: bool
    restricted: bool
    one_way: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime