import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.models.email_outbox import EmailOutbox
from app.services import mailer

logger = logging.getLogger("outbox")

BATCH_SIZE = 5
BUSY_DELAY = 2
IDLE_DELAY = 10


async def process_once() -> int:
    async with SessionLocal() as session:
        config = await mailer.load_config(session)
        if not config.enabled or not config.is_complete:
            return 0

        result = await session.execute(
            select(EmailOutbox)
            .where(
                EmailOutbox.status == "pending",
                EmailOutbox.next_attempt_at <= func.now(),
            )
            .order_by(EmailOutbox.id)
            .limit(BATCH_SIZE)
            .with_for_update(skip_locked=True)
        )
        rows = result.scalars().all()

        for row in rows:
            try:
                await mailer.deliver(
                    config, row.to_email, row.subject, row.body_text, row.body_html
                )
            except Exception as exc:
                row.attempts += 1
                row.last_error = f"{type(exc).__name__}: {exc}"[:500]
                if row.attempts >= row.max_attempts:
                    row.status = "failed"
                else:
                    delay = min(2**row.attempts, 60)
                    row.next_attempt_at = datetime.now(timezone.utc) + timedelta(
                        minutes=delay
                    )
            else:
                row.status = "sent"
                row.sent_at = datetime.now(timezone.utc)
                row.last_error = None

        await session.commit()
        return len(rows)


async def run_worker(stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            processed = await process_once()
        except Exception:
            logger.exception("outbox cycle failed")
            processed = 0
        try:
            await asyncio.wait_for(
                stop.wait(), timeout=BUSY_DELAY if processed else IDLE_DELAY
            )
        except asyncio.TimeoutError:
            pass