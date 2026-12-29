"""Front -> back round-trip check."""

from fastapi import APIRouter

from turnix_back.api.dependencies import SettingsDep
from turnix_back.api.openapi import PUBLIC_OPERATION
from turnix_back.schemas.ping import PingResponse

router = APIRouter(tags=["ping"])


@router.get("/ping", operation_id="getPing", openapi_extra=PUBLIC_OPERATION)
def get_ping(settings: SettingsDep) -> PingResponse:
    return PingResponse(message="pong", version=settings.effective_version)
