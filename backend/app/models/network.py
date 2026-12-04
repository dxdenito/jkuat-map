from geoalchemy2 import Geometry
from sqlalchemy import Boolean, Float, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.mixins import EditorMixin, TimestampMixin


class Node(Base):
    __tablename__ = "nodes"

    id: Mapped[int] = mapped_column(primary_key=True)
    campus_id: Mapped[int] = mapped_column(
        ForeignKey("campuses.id", ondelete="RESTRICT"), index=True
    )
    kind: Mapped[str] = mapped_column(String(20), default="junction")
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    geom = mapped_column(Geometry("POINT", srid=0))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Edge(EditorMixin, TimestampMixin, Base):
    __tablename__ = "edges"

    id: Mapped[int] = mapped_column(primary_key=True)
    campus_id: Mapped[int] = mapped_column(
        ForeignKey("campuses.id", ondelete="RESTRICT"), index=True
    )
    from_node_id: Mapped[int] = mapped_column(
        ForeignKey("nodes.id", ondelete="CASCADE"), index=True
    )
    to_node_id: Mapped[int] = mapped_column(
        ForeignKey("nodes.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(20), default="pathway")
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    geom = mapped_column(Geometry("LINESTRING", srid=0))
    length: Mapped[float] = mapped_column(Float, default=0)
    pedestrian_ok: Mapped[bool] = mapped_column(Boolean, default=True)
    restricted: Mapped[bool] = mapped_column(Boolean, default=False)
    one_way: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)