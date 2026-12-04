from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.notification import Notification
from app.models.user import User
from app.schemas.notification import NotificationOut, TestNotificationIn
from app.services import audit
from app.services.notifications import notify

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=list[NotificationOut])
async def list_notifications(
    limit: int = Query(30, ge=1, le=100),
    before_id: int | None = None,
    unread_only: bool = False,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    stmt = (
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.id.desc())
        .limit(limit)
    )
    if before_id is not None:
        stmt = stmt.where(Notification.id < before_id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    result = await session.execute(stmt)
    return result.scalars().all()


@router.get("/unread-count")
async def unread_count(
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    result = await session.execute(
        select(func.count())
        .select_from(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
    )
    return {"count": result.scalar_one()}


@router.post("/read-all")
async def mark_all_read(
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    await session.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
        .values(is_read=True, read_at=func.now())
    )
    await session.commit()
    return {"status": "ok"}


@router.post("/test")
async def send_test_notification(
    data: TestNotificationIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.SETTINGS_MANAGE)),
):
    delivered = await notify(
        session,
        kind="info",
        title="Test notification",
        body="The notification service is working.",
        user_ids=[user.id],
        email=data.email,
    )
    await audit.record(session, "notifications.test", meta={"email": data.email})
    await session.commit()
    return {"delivered": delivered}


@router.post("/{notification_id}/read")
async def mark_read(
    notification_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    result = await session.execute(
        update(Notification)
        .where(Notification.id == notification_id, Notification.user_id == user.id)
        .values(is_read=True, read_at=func.now())
        .returning(Notification.id)
    )
    if result.first() is None:
        raise HTTPException(status_code=404, detail="Notification not found")
    await session.commit()
    return {"status": "ok"}