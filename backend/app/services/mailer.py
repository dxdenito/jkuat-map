from dataclasses import dataclass
from email.message import EmailMessage

import aiosmtplib
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.site_settings import get_group


@dataclass(frozen=True)
class EmailConfig:
    enabled: bool
    host: str
    port: int
    security: str
    username: str
    password: str
    from_address: str
    from_name: str

    @property
    def is_complete(self) -> bool:
        return bool(self.host.strip()) and "@" in self.from_address


async def load_config(session: AsyncSession) -> EmailConfig:
    values = await get_group(session, "email")
    return EmailConfig(
        enabled=bool(values.get("enabled", False)),
        host=values.get("host") or "",
        port=int(values.get("port") or 587),
        security=values.get("security") or "starttls",
        username=values.get("username") or "",
        password=values.get("password") or "",
        from_address=values.get("from_address") or "",
        from_name=values.get("from_name") or "JKUAT Campus Map",
    )


def build_message(
    config: EmailConfig, to: str, subject: str, text: str, html: str | None
) -> EmailMessage:
    message = EmailMessage()
    message["From"] = f"{config.from_name} <{config.from_address}>"
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)
    if html:
        message.add_alternative(html, subtype="html")
    return message


async def deliver(
    config: EmailConfig, to: str, subject: str, text: str, html: str | None = None
) -> None:
    message = build_message(config, to, subject, text, html)
    await aiosmtplib.send(
        message,
        hostname=config.host,
        port=config.port,
        username=config.username or None,
        password=config.password or None,
        start_tls=config.security == "starttls",
        use_tls=config.security == "ssl",
        timeout=15,
    )