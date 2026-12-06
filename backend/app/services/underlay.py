import io
from pathlib import Path

from PIL import Image
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.campus import Building
from app.models.feature import Feature
from app.models.network import Edge, Node

MAX_BYTES = 20 * 1024 * 1024
MAX_SIDE = 3200
ALLOWED = {"PNG", "JPEG", "WEBP"}

Image.MAX_IMAGE_PIXELS = 80_000_000


def underlay_file(campus_id: int) -> Path:
    return Path(settings.media_dir) / "underlay" / f"{campus_id}.webp"


def write_file(path: Path, content: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)


def process_image(data: bytes) -> tuple[bytes, int, int]:
    try:
        with Image.open(io.BytesIO(data)) as source:
            if source.format not in ALLOWED:
                raise ValueError("Upload a PNG, JPEG or WebP image")
            converted = source.convert("RGB")
    except ValueError:
        raise
    except Exception as error:
        raise ValueError("That file could not be read as an image") from error
    converted.thumbnail((MAX_SIDE, MAX_SIDE))
    buffer = io.BytesIO()
    converted.save(buffer, format="WEBP", quality=82, method=4)
    return buffer.getvalue(), converted.width, converted.height


async def map_extent(session: AsyncSession, campus_id: int) -> tuple[float, float]:
    queries = [
        select(
            func.max(func.ST_XMax(Building.footprint)), func.max(func.ST_YMax(Building.footprint))
        ).where(Building.campus_id == campus_id, Building.deleted_at.is_(None)),
        select(func.max(func.ST_X(Node.geom)), func.max(func.ST_Y(Node.geom))).where(
            Node.campus_id == campus_id
        ),
        select(func.max(func.ST_XMax(Edge.geom)), func.max(func.ST_YMax(Edge.geom))).where(
            Edge.campus_id == campus_id, Edge.deleted_at.is_(None)
        ),
        select(func.max(func.ST_XMax(Feature.geom)), func.max(func.ST_YMax(Feature.geom))).where(
            Feature.campus_id == campus_id, Feature.deleted_at.is_(None)
        ),
    ]
    max_x = 0.0
    max_y = 0.0
    for query in queries:
        row = (await session.execute(query)).one()
        max_x = max(max_x, float(row[0] or 0))
        max_y = max(max_y, float(row[1] or 0))
    return max_x, max_y