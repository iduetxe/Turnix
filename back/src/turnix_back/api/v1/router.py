"""Single router for every business endpoint under `/api/v1`.

Common dependencies (e.g. the authenticated user) are applied here in one place.
"""

from fastapi import APIRouter

from turnix_back.api.v1.ping import router as ping_router

API_V1_PREFIX = "/api/v1"

api_v1_router = APIRouter(prefix=API_V1_PREFIX)
api_v1_router.include_router(ping_router)
