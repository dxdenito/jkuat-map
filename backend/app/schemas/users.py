import re
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.core.passwords import validate_password

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def validate_email(value: str) -> str:
    cleaned = value.strip().lower()
    if not EMAIL_PATTERN.match(cleaned):
        raise ValueError("Enter a valid email address")
    return cleaned


Password = Annotated[str, AfterValidator(validate_password)]
Email = Annotated[str, Field(max_length=255), AfterValidator(validate_email)]
Role = Literal["super_admin", "admin"]


class UserCreate(BaseModel):
    email: Email
    full_name: str = Field("", max_length=120)
    role: Role = "admin"
    password: Password


class UserUpdate(BaseModel):
    full_name: str | None = Field(None, max_length=120)
    role: Role | None = None
    is_active: bool | None = None


class PasswordReset(BaseModel):
    password: Password


class UserAdminOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    must_change_password: bool
    last_login_at: datetime | None
    created_at: datetime