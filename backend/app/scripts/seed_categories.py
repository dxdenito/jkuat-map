import asyncio

from sqlalchemy import select

from app.core.db import SessionLocal, engine
from app.models.campus import Category


def building(slug: str, name: str, fill: str, stroke: str) -> tuple[str, str, str, dict]:
    return ("building", slug, name, {"fill": fill, "stroke": stroke})


def feature(slug: str, name: str, fill: str, stroke: str) -> tuple[str, str, str, dict]:
    return ("feature", slug, name, {"fill": fill, "stroke": stroke})


CATEGORIES = [
    building("academic", "Academic", "#f9e4d0", "#c98a5b"),
    building("administrative", "Administrative", "#e7def5", "#8e72b8"),
    building("hostel", "Hostel", "#fbe0e6", "#c9708a"),
    building("library", "Library", "#dff0f7", "#5b9bb8"),
    building("laboratory", "Laboratory", "#e1f2e0", "#6aa56a"),
    building("health", "Health", "#fde2e2", "#d0716f"),
    building("worship", "Worship", "#f4ecd4", "#b59a4a"),
    building("commercial", "Commercial", "#fdeccb", "#cc9a3e"),
    building("workshop", "Workshop", "#e5e5e5", "#8a8a8a"),
    building("other", "Other", "#ececec", "#9a9a9a"),
    feature("parking", "Parking", "#e6eaee", "#9aa5b1"),
    feature("sports", "Sports field", "#bfeedd", "#4fb58a"),
    feature("playground", "Playground", "#d8f2c9", "#7bbf5a"),
    feature("swimming_pool", "Swimming pool", "#bfe3f5", "#4a9cc7"),
    feature("garden", "Garden", "#d4efd0", "#7cc27a"),
    feature("gate", "Gate", "#f9d6d6", "#d06a6a"),
    feature("bus_stop", "Bus stop", "#fde9c4", "#d6a13a"),
    feature("cafeteria", "Cafeteria", "#fde0cc", "#d98a52"),
    feature("water", "Water", "#bcd9f2", "#5b93c9"),
    feature("landmark", "Landmark", "#efe0f7", "#a77bc4"),
]


async def main() -> None:
    async with SessionLocal() as session:
        result = await session.execute(select(Category.scope, Category.slug))
        existing = {(scope, slug) for scope, slug in result.all()}
        added = 0
        for order, (scope, slug, name, style) in enumerate(CATEGORIES):
            if (scope, slug) in existing:
                continue
            session.add(
                Category(scope=scope, slug=slug, name=name, style=style, sort_order=order)
            )
            added += 1
        await session.commit()
    await engine.dispose()
    print(f"Added {added} categories")


if __name__ == "__main__":
    asyncio.run(main())