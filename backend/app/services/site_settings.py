from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.context import get_context
from app.core.crypto import decrypt, encrypt
from app.models.site_setting import SiteSetting


async def get_setting(session: AsyncSession, key: str, default: Any = None) -> Any:
    row = await session.get(SiteSetting, key)
    if row is None:
        return default
    if row.is_secret:
        token = row.value.get("ciphertext")
        decrypted = decrypt(token) if token else None
        return decrypted if decrypted is not None else default
    return row.value.get("data", default)


async def get_group(session: AsyncSession, prefix: str) -> dict[str, Any]:
    result = await session.execute(
        select(SiteSetting).where(SiteSetting.key.like(f"{prefix}.%"))
    )
    values: dict[str, Any] = {}
    for row in result.scalars():
        name = row.key[len(prefix) + 1 :]
        if row.is_secret:
            token = row.value.get("ciphertext")
            values[name] = decrypt(token) if token else None
        else:
            values[name] = row.value.get("data")
    return values


async def set_setting(
    session: AsyncSession, key: str, value: Any, *, secret: bool = False
) -> None:
    ctx = get_context()
    actor_id = ctx.actor_id if ctx else None
    payload = {"ciphertext": encrypt(str(value))} if secret else {"data": value}
    row = await session.get(SiteSetting, key)
    if row is None:
        session.add(
            SiteSetting(key=key, value=payload, is_secret=secret, updated_by_id=actor_id)
        )
    else:
        row.value = payload
        row.is_secret = secret
        row.updated_by_id = actor_id