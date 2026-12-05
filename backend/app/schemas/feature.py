from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import AliasList, Description, OptionalName160, StyleDict
from app.schemas.geometry import AnyGeometry

Layer = Literal[
    "boundary",
    "garden",
    "tree",
    "sports",
    "playground",
    "swimming_pool",
    "parking",
    "water",
    "bus_stop",
    "cafeteria",
    "library",
    "hostel",
    "landmark",
    "other",
]


class FeatureIn(BaseModel):
    campus_id: int | None = None
    layer: Layer
    category_id: int | None = None
    name: OptionalName160 = ""
    description: Description = ""
    aliases: AliasList = Field(default_factory=list)
    geometry: AnyGeometry
    access_node_id: int | None = None
    style: StyleDict = Field(default_factory=dict)
    properties: StyleDict = Field(default_factory=dict)
    is_searchable: bool = False
    is_active: bool = True

    @model_validator(mode="after")
    def check_searchable(self):
        if self.is_searchable and not self.name:
            raise ValueError("A searchable feature needs a name")
        return self


class FeatureUpdate(BaseModel):
    layer: Layer | None = None
    category_id: int | None = None
    name: OptionalName160 | None = None
    description: Description | None = None
    aliases: AliasList | None = None
    geometry: AnyGeometry | None = None
    access_node_id: int | None = None
    style: StyleDict | None = None
    properties: StyleDict | None = None
    is_searchable: bool | None = None
    is_active: bool | None = None


class FeatureOut(BaseModel):
    id: int
    campus_id: int
    category_id: int | None
    layer: str
    name: str
    description: str
    aliases: list[str]
    geometry: dict
    access_node_id: int | None
    style: dict
    properties: dict
    is_searchable: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime