import time
from collections import deque

from fastapi import HTTPException, status

from app.core.context import get_context


class RateLimiter:
    def __init__(self, limit: int, window: float):
        self.limit = limit
        self.window = window
        self.hits: dict[str, deque[float]] = {}

    def prune(self, now: float) -> None:
        cutoff = now - self.window
        stale = [key for key, queue in self.hits.items() if not queue or queue[-1] <= cutoff]
        for key in stale:
            del self.hits[key]

    def check(self, key: str) -> None:
        now = time.monotonic()
        queue = self.hits.get(key)
        if queue is None:
            if len(self.hits) > 20000:
                self.prune(now)
            queue = self.hits[key] = deque()
        cutoff = now - self.window
        while queue and queue[0] <= cutoff:
            queue.popleft()
        if len(queue) >= self.limit:
            retry = max(1, int(queue[0] + self.window - now) + 1)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please slow down.",
                headers={"Retry-After": str(retry)},
            )
        queue.append(now)


def rate_limit(limiter: RateLimiter):
    async def dependency() -> None:
        ctx = get_context()
        limiter.check(ctx.ip if ctx and ctx.ip else "unknown")

    return dependency