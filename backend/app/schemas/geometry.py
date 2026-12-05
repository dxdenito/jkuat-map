from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator

Coordinate = Annotated[float, Field(allow_inf_nan=False, ge=-1000000, le=1000000)]
Position = tuple[Coordinate, Coordinate]


class PointGeometry(BaseModel):
    type: Literal["Point"]
    coordinates: Position


class LineStringGeometry(BaseModel):
    type: Literal["LineString"]
    coordinates: list[Position]

    @model_validator(mode="after")
    def check_points(self):
        if len(self.coordinates) < 2 or len(self.coordinates) > 2000:
            raise ValueError("A line needs between 2 and 2000 points")
        return self


class PolygonGeometry(BaseModel):
    type: Literal["Polygon"]
    coordinates: list[list[Position]]

    @model_validator(mode="after")
    def check_rings(self):
        if not self.coordinates or len(self.coordinates) > 20:
            raise ValueError("A polygon needs between 1 and 20 rings")
        total = 0
        for ring in self.coordinates:
            if len(ring) < 4 or ring[0] != ring[-1]:
                raise ValueError("Each ring must be closed and have at least 3 distinct points")
            total += len(ring)
        if total > 2000:
            raise ValueError("The polygon has too many points")
        return self


AnyGeometry = Annotated[
    PointGeometry | LineStringGeometry | PolygonGeometry, Field(discriminator="type")
]