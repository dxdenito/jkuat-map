from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.common import AliasList, Description, Name160, StyleDict
from app.schemas.geometry import PointGeometry, PolygonGeometry

CODE_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9_.-]*$"


class BuildingIn(BaseModel):
    campus_id: int | None = None
    code: str = Field(min_length=1, max_length=40, pattern=CODE_PATTERN)
    name: Name160
    category_id: int | None = None
    description: Description = ""
    aliases: AliasList = Field(default_factory=list)
    footprint: PolygonGeometry
    label_point: PointGeometry | None = None
    entrance_node_id: int | None = None
    style: StyleDict = Field(default_factory=dict)
    is_active: bool = True


class BuildingUpdate(BaseModel):
    code: str | None = Field(None, min_length=1, max_length=40, pattern=CODE_PATTERN)
    name: Name160 | None = None
    category_id: int | None = None
    description: Description | None = None
    aliases: AliasList | None = None
    footprint: PolygonGeometry | None = None
    label_point: PointGeometry | None = None
    entrance_node_id: int | None = None
    style: StyleDict | None = None
    is_active: bool | None = None


class BuildingOut(BaseModel):
    id: int
    campus_id: int
    code: str
    name: str
    category_id: int | None
    description: str
    aliases: list[str]
    footprint: dict
    label_point: dict | None
    entrance_node_id: int | None
    style: dict
    is_active: bool
    destination_count: int
    created_at: datetime
    updated_at: datetime