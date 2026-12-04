from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.context import get_context
from app.core.cookies import ACCESS_COOKIE
from app.core.db import get_session
from app.core.permissions import Permission, has_permission
from app.core.security import decode_access_token
from app.models.user import User
from app.services import audit

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated"
    )


async def verify_origin(request: Request) -> None:
    if request.method in SAFE_METHODS:
        return
    origin = request.headers.get("origin")
    if origin is None:
        return
    own = f"{request.url.scheme}://{request.headers.get('host', '')}"
    if origin == own or origin in settings.cors_origins:
        return
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Origin not allowed")


async def get_current_user(
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> User:
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        raise unauthorized()
    payload = decode_access_token(token)
    if payload is None:
        raise unauthorized()
    user = await session.get(User, int(payload["sub"]))
    if (
        user is None
        or not user.is_active
        or user.token_version != payload.get("tv")
    ):
        raise unauthorized()
    ctx = get_context()
    if ctx is not None:
        ctx.actor_id = user.id
        ctx.actor_email = user.email
        ctx.actor_role = user.role
    return user


def require_permission(permission: Permission):
    async def checker(
        user: User = Depends(get_current_user),
        session: AsyncSession = Depends(get_session),
    ) -> User:
        if not has_permission(user.role, permission):
            await audit.record(
                session,
                "auth.permission_denied",
                outcome="denied",
                meta={"permission": permission.value},
            )
            await session.commit()
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
        return user

    return checker