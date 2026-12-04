from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.context import get_context
from app.core.db import get_session
from app.core.permissions import Permission, has_permission
from app.core.security import decode_access_token
from app.models.user import User
from app.services import audit

bearer = HTTPBearer(auto_error=False)


def unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: AsyncSession = Depends(get_session),
) -> User:
    if credentials is None:
        raise unauthorized()
    payload = decode_access_token(credentials.credentials)
    if payload is None:
        raise unauthorized()
    user = await session.get(User, int(payload["sub"]))
    if user is None or not user.is_active:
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