"""Liveness probe, outside the versioned (and future authenticated) router."""

from fastapi import APIRouter

from turnix_back.api.openapi import PUBLIC_OPERATION
from turnix_back.schemas.health import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", operation_id="getHealth", openapi_extra=PUBLIC_OPERATION)
def get_health() -> HealthResponse:
    return HealthResponse(status="ok")
