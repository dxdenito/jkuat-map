from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.deps import get_current_user
from app.core.context import get_context
from app.core.db import get_session
from app.core.security import DUMMY_HASH, create_access_token, verify_password
from app.models.user import User
from app.schemas.auth import LoginIn, TokenOut, UserOut
from app.services import audit

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenOut)
async def login(data: LoginIn, session: AsyncSession = Depends(get_session)):
    email = data.email.strip().lower()
    result = await session.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    hashed = user.password_hash if user else DUMMY_HASH
    valid = await run_in_threadpool(verify_password, data.password, hashed)

    reason = None
    if user is None:
        reason = "unknown_user"
    elif not valid:
        reason = "bad_password"
    elif not user.is_active:
        reason = "inactive"

    if reason is not None:
        await audit.record(
            session,
            "auth.login",
            outcome="failure",
            entity_type="user",
            entity_id=user.id if user else None,
            actor_id=user.id if user else None,
            actor_email=email,
            meta={"reason": reason},
        )
        await session.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    ctx = get_context()
    if ctx is not None:
        ctx.actor_id = user.id
        ctx.actor_email = user.email
        ctx.actor_role = user.role
    await audit.record(session, "auth.login", entity_type="user", entity_id=user.id)
    await session.commit()
    return TokenOut(access_token=create_access_token(str(user.id), user.role))


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)):
    return user