import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, delete, or_, text

from app.core.db import SessionLocal
from app.models.audit import AuditLog
from app.models.email_outbox import EmailOutbox
from app.models.notification import Notification
from app.models.refresh_token import RefreshToken
from app.services import audit
from app.services.site_settings import get_setting

logger = logging.getLogger("maintenance")

INITIAL_DELAY = 60
INTERVAL = 3600
DEFAULT_AUDIT_DAYS = 365


async def maintain() -> None:
    now = datetime.now(timezone.utc)
    async with SessionLocal() as session:
        await session.execute(
            delete(RefreshToken).where(
                or_(
                    RefreshToken.expires_at < now,
                    and_(
                        RefreshToken.revoked_at.is_not(None),
                        RefreshToken.revoked_at < now - timedelta(days=30),
                    ),
                )
            )
        )
        await session.execute(
            delete(Notification).where(
                Notification.is_read.is_(True),
                Notification.read_at < now - timedelta(days=90),
            )
        )
        await session.execute(
            delete(EmailOutbox).where(
                EmailOutbox.status.in_(["sent", "failed"]),
                EmailOutbox.created_at < now - timedelta(days=30),
            )
        )

        days = await get_setting(session, "retention.audit_days", DEFAULT_AUDIT_DAYS)
        if isinstance(days, int) and days > 0:
            await session.execute(text("SET LOCAL app.audit_purge = 'on'"))
            result = await session.execute(
                delete(AuditLog).where(AuditLog.created_at < now - timedelta(days=days))
            )
            removed = result.rowcount or 0
            if removed:
                await audit.record(
                    session,
                    "audit.purge",
                    meta={"deleted": removed, "retention_days": days},
                )
        await session.commit()


async def run_maintenance(stop: asyncio.Event) -> None:
    try:
        await asyncio.wait_for(stop.wait(), timeout=INITIAL_DELAY)
        return
    except asyncio.TimeoutError:
        pass
    while not stop.is_set():
        try:
            await maintain()
        except Exception:
            logger.exception("maintenance cycle failed")
        try:
            await asyncio.wait_for(stop.wait(), timeout=INTERVAL)
        except asyncio.TimeoutError:
            pass