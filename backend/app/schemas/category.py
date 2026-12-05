from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import Name120, StyleDict

Scope = Literal["building", "feature", "destination"]


class CategoryIn(BaseModel):
    scope: Scope
    slug: str = Field(min_length=2, max_length=60, pattern=r"^[a-z0-9][a-z0-9_-]*$")
    name: Name120
    style: StyleDict = Field(default_factory=dict)
    sort_order: int = 0


class CategoryUpdate(BaseModel):
    name: Name120 | None = None
    style: StyleDict | None = None
    sort_order: int | None = None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    scope: str
    slug: str
    name: str
    style: dict
    sort_order: int