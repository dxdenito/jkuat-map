from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.context import get_context
from app.core.cookies import REFRESH_COOKIE, clear_auth_cookies, set_auth_cookies
from app.core.db import get_session
from app.core.security import DUMMY_HASH, create_access_token, hash_password, verify_password
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.auth import LoginIn, PasswordChangeIn, UserOut
from app.services import audit, auth_session, login_guard

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=UserOut)
async def login(
    data: LoginIn,
    response: Response,
    session: AsyncSession = Depends(get_session),
):
    email = data.email.strip().lower()
    ctx = get_context()
    ip = ctx.ip if ctx else None

    if await login_guard.is_locked(session, email, ip):
        await audit.record(
            session,
            "auth.login",
            outcome="blocked",
            actor_email=email,
            meta={"reason": "rate_limited"},
        )
        await session.commit()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed attempts. Try again later.",
            headers={"Retry-After": str(settings.login_window_minutes * 60)},
        )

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

    if ctx is not None:
        ctx.actor_id = user.id
        ctx.actor_email = user.email
        ctx.actor_role = user.role
    user.last_login_at = func.now()
    refresh_token = await auth_session.create_refresh_token(session, user.id)
    await audit.record(session, "auth.login", entity_type="user", entity_id=user.id)
    await session.commit()

    access_token = create_access_token(str(user.id), user.role, user.token_version)
    set_auth_cookies(response, access_token, refresh_token)
    return user


@router.post("/refresh", response_model=UserOut)
async def refresh(
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
):
    raw = request.cookies.get(REFRESH_COOKIE)
    result = await auth_session.rotate_refresh_token(session, raw) if raw else None

    if result is None or result.user is None:
        reason = result.reason if result else "missing"
        if reason in ("reuse", "inactive"):
            await audit.record(
                session,
                "auth.refresh",
                outcome="denied",
                entity_type="user",
                entity_id=result.user_id if result else None,
                actor_id=result.user_id if result else None,
                meta={"reason": reason},
            )
        await session.commit()
        failure = JSONResponse(status_code=401, content={"detail": "Not authenticated"})
        if reason != "race":
            clear_auth_cookies(failure)
        return failure

    user = result.user
    await session.commit()
    access_token = create_access_token(str(user.id), user.role, user.token_version)
    set_auth_cookies(response, access_token, result.refresh_token)
    return user


@router.post("/logout")
async def logout(request: Request, session: AsyncSession = Depends(get_session)):
    raw = request.cookies.get(REFRESH_COOKIE)
    if raw:
        row = await auth_session.find_token(session, raw)
        if row is not None:
            await auth_session.revoke_family(session, row.family_id)
            user = await session.get(User, row.user_id)
            await audit.record(
                session,
                "auth.logout",
                entity_type="user",
                entity_id=row.user_id,
                actor_id=row.user_id,
                actor_email=user.email if user else None,
                actor_role=user.role if user else None,
            )
        await session.commit()
    response = JSONResponse(content={"status": "ok"})
    clear_auth_cookies(response)
    return response


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)):
    return user


@router.post("/password", response_model=UserOut)
async def change_password(
    data: PasswordChangeIn,
    response: Response,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    valid = await run_in_threadpool(verify_password, data.current_password, user.password_hash)
    if not valid:
        await audit.record(
            session,
            "auth.password.change",
            outcome="failure",
            entity_type="user",
            entity_id=user.id,
            meta={"reason": "bad_current_password"},
        )
        await session.commit()
        raise HTTPException(status_code=400, detail="The current password is incorrect")
    if data.current_password == data.new_password:
        raise HTTPException(status_code=422, detail="Choose a password you have not used just now")

    user.password_hash = await run_in_threadpool(hash_password, data.new_password)
    user.must_change_password = False
    user.token_version += 1
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=func.now())
    )
    refresh_token = await auth_session.create_refresh_token(session, user.id)
    await audit.record(session, "auth.password.change", entity_type="user", entity_id=user.id)
    await session.commit()

    set_auth_cookies(
        response,
        create_access_token(str(user.id), user.role, user.token_version),
        refresh_token,
    )
    return user