from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import AliasList, Description, Name200

DestinationKind = Literal[
    "office",
    "department",
    "school",
    "faculty",
    "lecture_hall",
    "laboratory",
    "library",
    "hostel",
    "other",
]


class DestinationIn(BaseModel):
    kind: DestinationKind = "office"
    name: Name200
    aliases: AliasList = Field(default_factory=list)
    description: Description = ""
    floor: str | None = Field(None, max_length=40)
    is_active: bool = True


class DestinationUpdate(BaseModel):
    kind: DestinationKind | None = None
    name: Name200 | None = None
    aliases: AliasList | None = None
    description: Description | None = None
    floor: str | None = Field(None, max_length=40)
    is_active: bool | None = None


class DestinationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    building_id: int
    kind: str
    name: str
    aliases: list[str]
    description: str
    floor: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime