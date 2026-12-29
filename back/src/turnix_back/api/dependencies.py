"""Shared FastAPI dependencies."""

from typing import Annotated

from fastapi import Depends, Request

from turnix_back.config import Settings


def get_settings(request: Request) -> Settings:
    """Settings the app was created with (stored on `app.state` by `create_app`)."""
    settings: Settings = request.app.state.settings
    return settings


SettingsDep = Annotated[Settings, Depends(get_settings)]
