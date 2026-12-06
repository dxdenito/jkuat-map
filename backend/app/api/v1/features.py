from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.campus import Campus, Category
from app.models.feature import Feature
from app.models.network import Node
from app.models.user import User
from app.schemas.feature import FeatureIn, FeatureOut, FeatureUpdate, Layer
from app.services import audit
from app.services.geo import geojson_out, geom_expr, parse_geojson
from app.services.map_access import check_geometry, resolve_campus
from app.services.text import feature_search_text, normalize
from app.services.network_edit import nearest_node_to

router = APIRouter(prefix="/features", tags=["features"])

AUDIT_SKIP = {"created_at", "updated_at"}
SIMPLE_FIELDS = (
    "layer",
    "category_id",
    "name",
    "description",
    "aliases",
    "access_node_id",
    "style",
    "properties",
    "is_searchable",
    "is_active",
)
NON_NULL_FIELDS = (
    "layer",
    "name",
    "description",
    "aliases",
    "geometry",
    "style",
    "properties",
    "is_searchable",
    "is_active",
)


def feature_select():
    return select(Feature, geojson_out(Feature.geom).label("geometry_json")).where(
        Feature.deleted_at.is_(None)
    )


def serialize_feature(row) -> dict[str, Any]:
    feature, geometry_json = row
    return {
        "id": feature.id,
        "campus_id": feature.campus_id,
        "category_id": feature.category_id,
        "layer": feature.layer,
        "name": feature.name,
        "description": feature.description,
        "aliases": list(feature.aliases or []),
        "geometry": parse_geojson(geometry_json),
        "access_node_id": feature.access_node_id,
        "style": feature.style,
        "properties": feature.properties,
        "is_searchable": feature.is_searchable,
        "is_active": feature.is_active,
        "created_at": feature.created_at,
        "updated_at": feature.updated_at,
    }


async def fetch_feature(session: AsyncSession, feature_id: int) -> dict[str, Any] | None:
    result = await session.execute(
        feature_select()
        .where(Feature.id == feature_id)
        .execution_options(populate_existing=True)
    )
    row = result.one_or_none()
    return serialize_feature(row) if row else None


def audit_view(data: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in data.items() if key not in AUDIT_SKIP}


async def check_refs(
    session: AsyncSession, category_id: int | None, access_node_id: int | None
) -> None:
    if category_id is not None:
        category = await session.get(Category, category_id)
        if category is None or category.scope != "feature":
            raise HTTPException(status_code=422, detail="Unknown feature category")
    if access_node_id is not None and await session.get(Node, access_node_id) is None:
        raise HTTPException(status_code=422, detail="Unknown access node")


async def get_or_404(session: AsyncSession, feature_id: int) -> Feature:
    feature = await session.get(Feature, feature_id)
    if feature is None or feature.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Feature not found")
    return feature


@router.get("", response_model=list[FeatureOut])
async def list_features(
    campus_id: int | None = None,
    layer: Layer | None = None,
    q: str | None = Query(None, max_length=100),
    limit: int = Query(500, ge=1, le=2000),
    after_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    stmt = feature_select().order_by(Feature.id).limit(limit)
    if campus_id is not None:
        stmt = stmt.where(Feature.campus_id == campus_id)
    if layer:
        stmt = stmt.where(Feature.layer == layer)
    if after_id is not None:
        stmt = stmt.where(Feature.id > after_id)
    if q:
        needle = normalize(q)
        if needle:
            stmt = stmt.where(Feature.search_text.contains(needle, autoescape=True))
    result = await session.execute(stmt)
    return [serialize_feature(row) for row in result.all()]


@router.get("/{feature_id}", response_model=FeatureOut)
async def get_feature(
    feature_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    data = await fetch_feature(session, feature_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Feature not found")
    return data


@router.post("", response_model=FeatureOut, status_code=201)
async def create_feature(
    data: FeatureIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    campus = await resolve_campus(session, data.campus_id)
    geometry = data.geometry.model_dump(mode="json")
    await check_geometry(session, geometry, campus)
    await check_refs(session, data.category_id, data.access_node_id)
    access_node_id = data.access_node_id
    if access_node_id is None and data.is_searchable:
        nearby = await nearest_node_to(session, campus.id, geometry, 120.0)
        if nearby is not None:
            access_node_id = nearby.id

    feature = Feature(
        campus_id=campus.id,
        category_id=data.category_id,
        layer=data.layer,
        name=data.name,
        description=data.description,
        aliases=data.aliases,
        geom=geom_expr(geometry),
        access_node_id=access_node_id,
        style=data.style,
        properties=data.properties,
        search_text=feature_search_text(data.name, data.layer, data.aliases),
        is_searchable=data.is_searchable,
        is_active=data.is_active,
        created_by_id=user.id,
        updated_by_id=user.id,
    )
    session.add(feature)
    await session.flush()

    result = await fetch_feature(session, feature.id)
    await audit.record(
        session,
        "feature.create",
        entity_type="feature",
        entity_id=feature.id,
        after=audit_view(result),
    )
    await session.commit()
    return result


@router.patch("/{feature_id}", response_model=FeatureOut)
async def update_feature(
    feature_id: int,
    data: FeatureUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    feature = await get_or_404(session, feature_id)
    before = audit_view(await fetch_feature(session, feature_id))
    fields = data.model_dump(exclude_unset=True, mode="json")
    for key in NON_NULL_FIELDS:
        if key in fields and fields[key] is None:
            raise HTTPException(status_code=422, detail=f"{key} cannot be empty")

    await check_refs(session, fields.get("category_id"), fields.get("access_node_id"))

    if "geometry" in fields:
        campus = await session.get(Campus, feature.campus_id)
        await check_geometry(session, fields["geometry"], campus)
        feature.geom = geom_expr(fields["geometry"])

    for key in SIMPLE_FIELDS:
        if key in fields:
            setattr(feature, key, fields[key])

    if "geometry" in fields and "access_node_id" not in fields and feature.is_searchable:
        nearby = await nearest_node_to(session, feature.campus_id, fields["geometry"], 120.0)
        if nearby is not None:
            feature.access_node_id = nearby.id

    if feature.is_searchable and not feature.name:
        raise HTTPException(status_code=422, detail="A searchable feature needs a name")

    feature.search_text = feature_search_text(
        feature.name, feature.layer, list(feature.aliases or [])
    )
    feature.updated_by_id = user.id
    await session.flush()

    result = await fetch_feature(session, feature_id)
    await audit.record(
        session,
        "feature.update",
        entity_type="feature",
        entity_id=feature_id,
        before=before,
        after=audit_view(result),
    )
    await session.commit()
    return result


@router.delete("/{feature_id}", status_code=204)
async def delete_feature(
    feature_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.MAP_EDIT)),
):
    feature = await get_or_404(session, feature_id)
    before = audit_view(await fetch_feature(session, feature_id))
    feature.deleted_at = func.now()
    feature.is_active = False
    feature.updated_by_id = user.id
    await audit.record(
        session,
        "feature.delete",
        entity_type="feature",
        entity_id=feature_id,
        before=before,
    )
    await session.commit()
    return Response(status_code=204)