from uuid import uuid4

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.context import RequestContext, normalize_ip, request_context


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        client = scope.get("client")
        ctx = RequestContext(
            request_id=uuid4().hex,
            ip=normalize_ip(client[0] if client else None),
            user_agent=(headers.get("user-agent") or "")[:512] or None,
            method=scope["method"],
            path=scope["path"][:255],
        )
        token = request_context.set(ctx)

        async def send_with_id(message: Message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["X-Request-ID"] = ctx.request_id
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            request_context.reset(token)