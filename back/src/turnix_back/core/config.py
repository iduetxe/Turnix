"""Application settings loaded from environment variables."""

from importlib.metadata import version
from typing import Annotated

from fastapi import Depends, Request
from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

PACKAGE_NAME = "turnix-back"
DEFAULT_CORS_ALLOWED_ORIGINS = ["http://localhost:5173", "http://localhost:4173"]


class Settings(BaseSettings):
    """Runtime configuration. Only environment variables, never files with secrets."""

    model_config = SettingsConfigDict(extra="ignore")

    app_version: str | None = None
    cors_allowed_origins: Annotated[list[str], NoDecode] = list(DEFAULT_CORS_ALLOWED_ORIGINS)
    # Database (core/database.py, design D5). Cloud SQL through the connector with IAM
    # (no password) when DB_INSTANCE_CONNECTION_NAME is set; otherwise DATABASE_URL
    # (`postgresql+pg8000://...`) for local Docker.
    db_instance_connection_name: str | None = None
    db_name: str | None = None
    db_user: str | None = None
    database_url: str | None = None

    @field_validator(
        "app_version",
        "db_instance_connection_name",
        "db_name",
        "db_user",
        "database_url",
        mode="before",
    )
    @classmethod
    def _blank_is_unset(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("cors_allowed_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @property
    def effective_version(self) -> str:
        """Deployed version (`APP_VERSION`) or, if unset, the package version."""
        return self.app_version or version(PACKAGE_NAME)


def get_settings(request: Request) -> Settings:
    """Settings the app was created with (stored on `app.state` by `create_app`)."""
    settings: Settings = request.app.state.settings
    return settings


SettingsDep = Annotated[Settings, Depends(get_settings)]
