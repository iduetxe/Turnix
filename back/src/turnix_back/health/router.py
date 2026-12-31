"""Liveness probe (`GET /health`) and front -> back round-trip check (`GET /api/v1/ping`).

`router` is mounted at the root, outside the versioned (and future authenticated)
prefix; `v1_router` is mounted by `main.py` under `/api/v1`.
"""

from typing import Any

from fastapi import APIRouter

from turnix_back.core.config import SettingsDep
from turnix_back.health.schemas import HealthResponse, PingResponse

# Explicitly public operation (no authentication). `Any` mirrors FastAPI's
# `openapi_extra: dict[str, Any]` signature.
PUBLIC_OPERATION: dict[str, Any] = {"security": []}

router = APIRouter(tags=["health"])
v1_router = APIRouter(tags=["ping"])


@router.get("/health", operation_id="getHealth", openapi_extra=PUBLIC_OPERATION)
def get_health() -> HealthResponse:
    return HealthResponse(status="ok")


@v1_router.get("/ping", operation_id="getPing", openapi_extra=PUBLIC_OPERATION)
def get_ping(settings: SettingsDep) -> PingResponse:
    return PingResponse(message="pong", version=settings.effective_version)
