from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.email_outbox import EmailOutbox
from app.models.notification import Notification
from app.models.user import User
from app.services import mailer


async def notify(
    session: AsyncSession,
    *,
    kind: str,
    title: str,
    body: str = "",
    link: str | None = None,
    user_ids: list[int] | None = None,
    roles: list[str] | None = None,
    email: bool = False,
) -> int:
    conditions = []
    if user_ids:
        conditions.append(User.id.in_(user_ids))
    if roles:
        conditions.append(User.role.in_(roles))
    if not conditions:
        return 0

    result = await session.execute(
        select(User.id, User.email).where(User.is_active.is_(True), or_(*conditions))
    )
    targets = result.all()
    if not targets:
        return 0

    session.add_all(
        [
            Notification(user_id=user_id, kind=kind, title=title, body=body, link=link)
            for user_id, _ in targets
        ]
    )

    if email:
        config = await mailer.load_config(session)
        if config.enabled and config.is_complete:
            session.add_all(
                [
                    EmailOutbox(to_email=address, subject=title, body_text=body or title)
                    for _, address in targets
                ]
            )
    return len(targets)