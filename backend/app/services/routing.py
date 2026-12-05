import json

from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.routing.graph import RouteGraph
from app.services.publish import latest_snapshot

GRAPHS: dict[int, tuple[int, RouteGraph]] = {}


def build_graph(payload: bytes) -> RouteGraph:
    return RouteGraph.from_snapshot(json.loads(payload))


async def get_graph(session: AsyncSession, campus_id: int) -> RouteGraph | None:
    snapshot = await latest_snapshot(session, campus_id)
    if snapshot is None:
        return None
    version_id, _, payload = snapshot
    cached = GRAPHS.get(campus_id)
    if cached is not None and cached[0] == version_id:
        return cached[1]
    graph = await run_in_threadpool(build_graph, payload)
    GRAPHS[campus_id] = (version_id, graph)
    return graph