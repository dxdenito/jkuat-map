from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_permission
from app.core.db import get_session
from app.core.permissions import Permission
from app.models.user import User
from app.schemas.settings import EmailSettingsIn, EmailSettingsOut, EmailTestIn
from app.services import audit, mailer
from app.services.site_settings import set_setting

router = APIRouter(prefix="/settings", tags=["settings"])


def public_view(config: mailer.EmailConfig) -> EmailSettingsOut:
    return EmailSettingsOut(
        enabled=config.enabled,
        host=config.host,
        port=config.port,
        security=config.security,
        username=config.username,
        password_set=bool(config.password),
        from_address=config.from_address,
        from_name=config.from_name,
    )


def audit_view(config: mailer.EmailConfig) -> dict:
    data = asdict(config)
    data["password_set"] = bool(data.pop("password"))
    return data


@router.get("/email", response_model=EmailSettingsOut)
async def get_email_settings(
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.SETTINGS_MANAGE)),
):
    return public_view(await mailer.load_config(session))


@router.put("/email", response_model=EmailSettingsOut)
async def update_email_settings(
    data: EmailSettingsIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.SETTINGS_MANAGE)),
):
    before = await mailer.load_config(session)
    await set_setting(session, "email.enabled", data.enabled)
    await set_setting(session, "email.host", data.host.strip())
    await set_setting(session, "email.port", data.port)
    await set_setting(session, "email.security", data.security)
    await set_setting(session, "email.username", data.username.strip())
    await set_setting(session, "email.from_address", data.from_address.strip())
    await set_setting(session, "email.from_name", data.from_name.strip())
    if data.clear_password:
        await set_setting(session, "email.password", "", secret=True)
    elif data.password:
        await set_setting(session, "email.password", data.password, secret=True)
    await session.flush()
    after = await mailer.load_config(session)
    await audit.record(
        session,
        "settings.email.update",
        entity_type="settings",
        entity_id="email",
        before=audit_view(before),
        after=audit_view(after),
    )
    await session.commit()
    return public_view(after)


@router.post("/email/test")
async def test_email(
    data: EmailTestIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(require_permission(Permission.SETTINGS_MANAGE)),
):
    config = await mailer.load_config(session)
    if not config.is_complete:
        raise HTTPException(
            status_code=400, detail="Host and sender address must be saved first"
        )
    try:
        await mailer.deliver(
            config,
            data.to.strip(),
            "JKUAT Campus Map test email",
            "This is a test email from the JKUAT Campus Map system.",
        )
    except Exception as exc:
        message = f"{type(exc).__name__}: {exc}"[:300]
        await audit.record(
            session,
            "settings.email.test",
            outcome="failure",
            entity_type="settings",
            entity_id="email",
            meta={"to": data.to, "error": message},
        )
        await session.commit()
        raise HTTPException(status_code=502, detail=message)
    await audit.record(
        session,
        "settings.email.test",
        entity_type="settings",
        entity_id="email",
        meta={"to": data.to},
    )
    await session.commit()
    return {"status": "sent"}