from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")

    database_url: str
    secret_key: str
    encryption_key: str
    access_token_minutes: int = 15
    refresh_token_days: int = 14
    cookie_secure: bool = False
    login_window_minutes: int = 15
    login_max_failures_email: int = 5
    login_max_failures_ip: int = 20
    cors_origins: list[str] = ["http://localhost:3000"]
    media_dir: str = "media"


settings = Settings()