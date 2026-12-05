from fastapi import APIRouter, Depends

from app.api.deps import verify_origin
from app.api.v1 import (
    audit,
    auth,
    buildings,
    categories,
    destinations,
    notifications,
    settings,
)

api_router = APIRouter(dependencies=[Depends(verify_origin)])
api_router.include_router(auth.router)
api_router.include_router(audit.router)
api_router.include_router(settings.router)
api_router.include_router(notifications.router)
api_router.include_router(categories.router)
api_router.include_router(buildings.router)
api_router.include_router(destinations.router)