import ipaddress
from contextvars import ContextVar
from dataclasses import dataclass


@dataclass
class RequestContext:
    request_id: str
    ip: str | None
    user_agent: str | None
    method: str
    path: str
    actor_id: int | None = None
    actor_email: str | None = None
    actor_role: str | None = None


request_context: ContextVar[RequestContext | None] = ContextVar(
    "request_context", default=None
)


def get_context() -> RequestContext | None:
    return request_context.get()


def normalize_ip(host: str | None) -> str | None:
    if not host:
        return None
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        return str(address.ipv4_mapped)
    return str(address)