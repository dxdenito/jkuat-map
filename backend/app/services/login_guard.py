from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.audit import AuditLog


async def is_locked(session: AsyncSession, email: str, ip: str | None) -> bool:
    window_start = func.now() - timedelta(minutes=settings.login_window_minutes)
    base = (
        select(func.count())
        .select_from(AuditLog)
        .where(
            AuditLog.action == "auth.login",
            AuditLog.outcome == "failure",
            AuditLog.created_at > window_start,
        )
    )
    by_email = await session.execute(base.where(AuditLog.actor_email == email))
    if by_email.scalar_one() >= settings.login_max_failures_email:
        return True
    if ip:
        by_ip = await session.execute(base.where(AuditLog.ip == ip))
        if by_ip.scalar_one() >= settings.login_max_failures_ip:
            return True
    return False