from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.deps import require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.core.security import hash_password
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.users import PasswordReset, UserAdminOut, UserCreate, UserUpdate
from app.services import audit

router = APIRouter(prefix="/users", tags=["users"])


def view(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "is_active": user.is_active,
    }


async def get_or_404(session: AsyncSession, user_id: int) -> User:
    user = await session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    return user


async def revoke_sessions(session: AsyncSession, user: User) -> None:
    user.token_version += 1
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=func.now())
    )


async def other_super_admins(session: AsyncSession, excluding: int) -> int:
    result = await session.execute(
        select(func.count())
        .select_from(User)
        .where(User.role == "super_admin", User.is_active.is_(True), User.id != excluding)
    )
    return result.scalar_one()


@router.get("", response_model=list[UserAdminOut])
async def list_users(
    session: AsyncSession = Depends(get_session),
    actor: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    result = await session.execute(select(User).order_by(User.created_at).limit(500))
    return result.scalars().all()


@router.post("", response_model=UserAdminOut, status_code=201)
async def create_user(
    data: UserCreate,
    session: AsyncSession = Depends(get_session),
    actor: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    existing = await session.execute(select(User.id).where(User.email == data.email))
    if existing.first() is not None:
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    user = User(
        email=data.email,
        full_name=data.full_name.strip(),
        role=data.role,
        password_hash=await run_in_threadpool(hash_password, data.password),
        must_change_password=True,
    )
    session.add(user)
    await session.flush()
    await audit.record(
        session, "user.create", entity_type="user", entity_id=user.id, after=view(user)
    )
    await session.commit()
    await session.refresh(user)
    return user


@router.patch("/{user_id}", response_model=UserAdminOut)
async def update_user(
    user_id: int,
    data: UserUpdate,
    session: AsyncSession = Depends(get_session),
    actor: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    user = await get_or_404(session, user_id)
    fields = data.model_dump(exclude_unset=True)
    if fields.get("role", "x") is None or fields.get("is_active", True) is None:
        raise HTTPException(status_code=422, detail="Role and status cannot be empty")

    changes_role = "role" in fields and fields["role"] != user.role
    changes_active = "is_active" in fields and fields["is_active"] != user.is_active

    if user.id == actor.id and (changes_role or changes_active):
        raise HTTPException(
            status_code=422,
            detail="You cannot change your own role or deactivate your own account",
        )

    if (changes_role or changes_active) and user.role == "super_admin" and user.is_active:
        losing = (changes_role and fields["role"] != "super_admin") or (
            changes_active and fields["is_active"] is False
        )
        if losing and await other_super_admins(session, user.id) == 0:
            raise HTTPException(
                status_code=409, detail="At least one active super admin is required"
            )

    before = view(user)
    if "full_name" in fields and fields["full_name"] is not None:
        user.full_name = fields["full_name"].strip()
    if changes_role:
        user.role = fields["role"]
    if changes_active:
        user.is_active = fields["is_active"]
    if changes_role or changes_active:
        await revoke_sessions(session, user)
    await session.flush()
    await audit.record(
        session,
        "user.update",
        entity_type="user",
        entity_id=user.id,
        before=before,
        after=view(user),
    )
    await session.commit()
    await session.refresh(user)
    return user


@router.post("/{user_id}/password", response_model=UserAdminOut)
async def reset_password(
    user_id: int,
    data: PasswordReset,
    session: AsyncSession = Depends(get_session),
    actor: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    if user_id == actor.id:
        raise HTTPException(
            status_code=422, detail="Change your own password from the Account page"
        )
    user = await get_or_404(session, user_id)
    user.password_hash = await run_in_threadpool(hash_password, data.password)
    user.must_change_password = True
    await revoke_sessions(session, user)
    await session.flush()
    await audit.record(session, "user.password.reset", entity_type="user", entity_id=user.id)
    await session.commit()
    await session.refresh(user)
    return user


@router.post("/{user_id}/logout", response_model=UserAdminOut)
async def sign_out_everywhere(
    user_id: int,
    session: AsyncSession = Depends(get_session),
    actor: User = Depends(require_permission(Permission.USERS_MANAGE)),
):
    user = await get_or_404(session, user_id)
    await revoke_sessions(session, user)
    await session.flush()
    await audit.record(session, "user.sessions.revoke", entity_type="user", entity_id=user.id)
    await session.commit()
    await session.refresh(user)
    return user