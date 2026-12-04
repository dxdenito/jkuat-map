from datetime import datetime

from pydantic import BaseModel, ConfigDict, field_validator


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    actor_id: int | None
    actor_email: str | None
    actor_role: str | None
    action: str
    entity_type: str | None
    entity_id: str | None
    outcome: str
    ip: str | None
    user_agent: str | None
    request_id: str
    method: str
    path: str
    before: dict | None
    after: dict | None
    meta: dict

    @field_validator("ip", mode="before")
    @classmethod
    def format_ip(cls, value):
        if value is None:
            return None
        return str(getattr(value, "ip", value))