from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.context import get_context
from app.models.audit import AuditLog


async def record(
    session: AsyncSession,
    action: str,
    *,
    entity_type: str | None = None,
    entity_id: Any = None,
    before: dict | None = None,
    after: dict | None = None,
    outcome: str = "success",
    meta: dict | None = None,
    actor_id: int | None = None,
    actor_email: str | None = None,
    actor_role: str | None = None,
) -> None:
    ctx = get_context()
    session.add(
        AuditLog(
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            before=before,
            after=after,
            outcome=outcome,
            meta=meta or {},
            actor_id=actor_id if actor_id is not None else (ctx.actor_id if ctx else None),
            actor_email=actor_email or (ctx.actor_email if ctx else None),
            actor_role=actor_role or (ctx.actor_role if ctx else None),
            ip=ctx.ip if ctx else None,
            user_agent=ctx.user_agent if ctx else None,
            request_id=ctx.request_id if ctx else "",
            method=ctx.method if ctx else "",
            path=ctx.path if ctx else "",
        )
    )