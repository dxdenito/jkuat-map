from typing import Literal

from pydantic import BaseModel, Field, model_validator


class EmailSettingsIn(BaseModel):
    enabled: bool = False
    host: str = Field("", max_length=255)
    port: int = Field(587, ge=1, le=65535)
    security: Literal["none", "starttls", "ssl"] = "starttls"
    username: str = Field("", max_length=255)
    password: str | None = Field(None, max_length=512)
    clear_password: bool = False
    from_address: str = Field("", max_length=255)
    from_name: str = Field("JKUAT Campus Map", max_length=120)

    @model_validator(mode="after")
    def check_required(self):
        if self.enabled and (not self.host.strip() or "@" not in self.from_address):
            raise ValueError(
                "Host and a valid sender address are required to enable email"
            )
        return self


class EmailSettingsOut(BaseModel):
    enabled: bool
    host: str
    port: int
    security: str
    username: str
    password_set: bool
    from_address: str
    from_name: str


class EmailTestIn(BaseModel):
    to: str = Field(min_length=3, max_length=255)