from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.geometry import (
    AnyGeometry,
    LineStringGeometry,
    PointGeometry,
    PolygonGeometry,
)


class BuildingState(BaseModel):
    id: int
    code: str = Field(max_length=40)
    name: str = Field(max_length=160)
    category_id: int | None = None
    description: str = ""
    aliases: list[str] = Field(default_factory=list, max_length=50)
    footprint: PolygonGeometry
    label_point: PointGeometry | None = None
    entrance_node_id: int | None = None
    style: dict[str, Any] = Field(default_factory=dict)


class FeatureState(BaseModel):
    id: int
    layer: str = Field(max_length=30)
    name: str = Field("", max_length=160)
    description: str | None = None
    aliases: list[str] = Field(default_factory=list, max_length=50)
    category_id: int | None = None
    geometry: AnyGeometry
    access_node_id: int | None = None
    style: dict[str, Any] = Field(default_factory=dict)
    properties: dict[str, Any] = Field(default_factory=dict)
    searchable: bool = False


class NodeState(BaseModel):
    id: int
    kind: str = Field(max_length=20)
    name: str | None = Field(None, max_length=120)
    point: PointGeometry


class EdgeState(BaseModel):
    id: int
    a: int
    b: int
    kind: Literal["road", "pathway"]
    name: str | None = Field(None, max_length=120)
    path: LineStringGeometry
    pedestrian_ok: bool = True
    restricted: bool = False
    one_way: bool = False


class RestoreTarget(BaseModel):
    buildings: list[BuildingState] = Field(default_factory=list, max_length=5000)
    features: list[FeatureState] = Field(default_factory=list, max_length=30000)
    nodes: list[NodeState] = Field(default_factory=list, max_length=30000)
    edges: list[EdgeState] = Field(default_factory=list, max_length=30000)


class RestoreIn(RestoreTarget):
    campus_id: int | None = None