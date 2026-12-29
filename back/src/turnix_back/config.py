"""Application settings loaded from environment variables."""

from importlib.metadata import version
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

PACKAGE_NAME = "turnix-back"
DEFAULT_CORS_ALLOWED_ORIGINS = ["http://localhost:5173", "http://localhost:4173"]


class Settings(BaseSettings):
    """Runtime configuration. Only environment variables, never files with secrets."""

    model_config = SettingsConfigDict(extra="ignore")

    app_version: str | None = None
    cors_allowed_origins: Annotated[list[str], NoDecode] = list(DEFAULT_CORS_ALLOWED_ORIGINS)

    @field_validator("app_version", mode="before")
    @classmethod
    def _blank_version_is_unset(cls, value: object) -> object:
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
