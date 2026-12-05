from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.campus import Category
from app.models.user import User
from app.schemas.category import CategoryIn, CategoryOut, CategoryUpdate, Scope
from app.services import audit

router = APIRouter(prefix="/categories", tags=["categories"])


def category_view(category: Category) -> dict:
    return {
        "id": category.id,
        "scope": category.scope,
        "slug": category.slug,
        "name": category.name,
        "style": category.style,
        "sort_order": category.sort_order,
    }


async def get_or_404(session: AsyncSession, category_id: int) -> Category:
    category = await session.get(Category, category_id)
    if category is None:
        raise HTTPException(status_code=404, detail="Category not found")
    return category


@router.get("", response_model=list[CategoryOut])
async def list_categories(
    scope: Scope | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    stmt = select(Category).order_by(Category.scope, Category.sort_order, Category.name)
    if scope:
        stmt = stmt.where(Category.scope == scope)
    result = await session.execute(stmt)
    return result.scalars().all()


@router.post("", response_model=CategoryOut, status_code=201)
async def create_category(
    data: CategoryIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.CONTENT_EDIT)),
):
    existing = await session.execute(
        select(Category.id).where(Category.scope == data.scope, Category.slug == data.slug)
    )
    if existing.first() is not None:
        raise HTTPException(status_code=409, detail="A category with this slug already exists")
    category = Category(**data.model_dump())
    session.add(category)
    await session.flush()
    await audit.record(
        session,
        "category.create",
        entity_type="category",
        entity_id=category.id,
        after=category_view(category),
    )
    await session.commit()
    return category


@router.patch("/{category_id}", response_model=CategoryOut)
async def update_category(
    category_id: int,
    data: CategoryUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.CONTENT_EDIT)),
):
    category = await get_or_404(session, category_id)
    before = category_view(category)
    fields = data.model_dump(exclude_unset=True)
    for key, value in fields.items():
        if value is None:
            raise HTTPException(status_code=422, detail=f"{key} cannot be empty")
        setattr(category, key, value)
    await session.flush()
    await audit.record(
        session,
        "category.update",
        entity_type="category",
        entity_id=category.id,
        before=before,
        after=category_view(category),
    )
    await session.commit()
    return category


@router.delete("/{category_id}", status_code=204)
async def delete_category(
    category_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.CONTENT_EDIT)),
):
    category = await get_or_404(session, category_id)
    before = category_view(category)
    await session.delete(category)
    await audit.record(
        session,
        "category.delete",
        entity_type="category",
        entity_id=category_id,
        before=before,
    )
    await session.commit()
    return Response(status_code=204)