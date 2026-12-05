from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_session
from app.models.user import User
from app.services.map_access import resolve_campus
from app.services.network import network_health

router = APIRouter(prefix="/network", tags=["network"])


@router.get("/health")
async def health(
    campus_id: int | None = None,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
):
    campus = await resolve_campus(session, campus_id)
    return await network_health(session, campus.id)