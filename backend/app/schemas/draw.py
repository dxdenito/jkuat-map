from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import Name120


class SnapRef(BaseModel):
    type: Literal["node", "edge"]
    id: int | None = None


class DrawPoint(BaseModel):
    x: float = Field(allow_inf_nan=False, ge=-1000000, le=1000000)
    y: float = Field(allow_inf_nan=False, ge=-1000000, le=1000000)
    snap: SnapRef | None = None


class DrawIn(BaseModel):
    campus_id: int | None = None
    kind: Literal["road", "pathway"] = "road"
    name: Name120 | None = None
    points: list[DrawPoint] = Field(min_length=2, max_length=500)


class ConnectIn(BaseModel):
    campus_id: int | None = None
    node_id: int
    x: float = Field(allow_inf_nan=False, ge=-1000000, le=1000000)
    y: float = Field(allow_inf_nan=False, ge=-1000000, le=1000000)