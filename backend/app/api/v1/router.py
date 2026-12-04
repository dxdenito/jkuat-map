from fastapi import APIRouter

from app.api.v1 import audit, auth, notifications, settings

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(audit.router)
api_router.include_router(settings.router)
api_router.include_router(notifications.router)