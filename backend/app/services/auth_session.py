import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.context import get_context
from app.core.security import hash_token, new_refresh_token
from app.models.refresh_token import RefreshToken
from app.models.user import User

RACE_GRACE_SECONDS = 10


@dataclass
class RotationResult:
    user: User | None = None
    refresh_token: str | None = None
    reason: str | None = None
    user_id: int | None = None


async def create_refresh_token(
    session: AsyncSession, user_id: int, family_id: str | None = None
) -> str:
    ctx = get_context()
    raw = new_refresh_token()
    session.add(
        RefreshToken(
            user_id=user_id,
            family_id=family_id or uuid.uuid4().hex,
            token_hash=hash_token(raw),
            expires_at=datetime.now(timezone.utc)
            + timedelta(days=settings.refresh_token_days),
            ip=ctx.ip if ctx else None,
            user_agent=ctx.user_agent if ctx else None,
        )
    )
    return raw


async def revoke_family(session: AsyncSession, family_id: str) -> None:
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=func.now())
    )


async def find_token(session: AsyncSession, raw: str) -> RefreshToken | None:
    result = await session.execute(
        select(RefreshToken)
        .where(RefreshToken.token_hash == hash_token(raw))
        .with_for_update()
    )
    return result.scalar_one_or_none()


async def rotate_refresh_token(session: AsyncSession, raw: str) -> RotationResult:
    row = await find_token(session, raw)
    if row is None:
        return RotationResult(reason="unknown")

    now = datetime.now(timezone.utc)
    if row.revoked_at is not None:
        if (now - row.revoked_at).total_seconds() <= RACE_GRACE_SECONDS:
            return RotationResult(reason="race")
        await revoke_family(session, row.family_id)
        return RotationResult(reason="reuse", user_id=row.user_id)

    if row.expires_at <= now:
        return RotationResult(reason="expired")

    user = await session.get(User, row.user_id)
    if user is None or not user.is_active:
        await revoke_family(session, row.family_id)
        return RotationResult(reason="inactive", user_id=row.user_id)

    row.revoked_at = now
    new_raw = await create_refresh_token(session, user.id, row.family_id)
    return RotationResult(user=user, refresh_token=new_raw)