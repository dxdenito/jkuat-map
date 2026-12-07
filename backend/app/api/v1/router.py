from fastapi import APIRouter, Depends

from app.api.deps import verify_origin
from app.api.v1 import (
    audit,
    auth,
    buildings,
    campuses,
    categories,
    destinations,
    edges,
    features,
    map,
    network,
    nodes,
    notifications,
    placement,
    public,
    settings,
    users,
)

api_router = APIRouter(dependencies=[Depends(verify_origin)])
api_router.include_router(auth.router)
api_router.include_router(audit.router)
api_router.include_router(settings.router)
api_router.include_router(notifications.router)
api_router.include_router(campuses.router)
api_router.include_router(categories.router)
api_router.include_router(buildings.router)
api_router.include_router(destinations.router)
api_router.include_router(nodes.router)
api_router.include_router(edges.router)
api_router.include_router(features.router)
api_router.include_router(network.router)
api_router.include_router(map.router)
api_router.include_router(public.router)
api_router.include_router(placement.router)
api_router.include_router(users.router)