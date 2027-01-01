"""FastAPI application factory."""

from collections.abc import Sequence

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.params import Depends

from turnix_back.core.config import Settings
from turnix_back.core.errors import register_error_handlers
from turnix_back.health.router import router as health_router
from turnix_back.health.router import v1_router as health_v1_router
from turnix_back.services.router import router as services_router
from turnix_back.users.router import router as users_router

API_TITLE = "Turnix API"
# Version of the API contract (docs/contracts/openapi.yaml), not the deployed APP_VERSION.
API_CONTRACT_VERSION = "0.3.0"
# Relative server: the same contract applies to local, container and Cloud Run URLs.
API_SERVERS = [{"url": "/"}]
API_V1_PREFIX = "/api/v1"
CORS_ALLOWED_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
CORS_ALLOWED_HEADERS = ["Authorization", "Content-Type"]
CORS_MAX_AGE_SECONDS = 600


def create_app(
    settings: Settings | None = None,
    *,
    v1_dependencies: Sequence[Depends] = (),
) -> FastAPI:
    """Build the app.

    `v1_dependencies` are applied to every endpoint under `/api/v1` (never to
    `/health`), e.g. the authenticated-user dependency when auth arrives.
    """
    settings = settings or Settings()
    app = FastAPI(title=API_TITLE, version=API_CONTRACT_VERSION, servers=API_SERVERS)
    app.state.settings = settings
    register_error_handlers(app)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_allowed_origins,
        allow_methods=CORS_ALLOWED_METHODS,
        allow_headers=CORS_ALLOWED_HEADERS,
        allow_credentials=False,
        max_age=CORS_MAX_AGE_SECONDS,
    )
    app.include_router(health_router)
    app.include_router(_build_api_v1_router(), dependencies=list(v1_dependencies))
    return app


def _build_api_v1_router() -> APIRouter:
    """Single router for every business endpoint under `/api/v1` (one per app)."""
    api_v1_router = APIRouter(prefix=API_V1_PREFIX)
    api_v1_router.include_router(health_v1_router)
    api_v1_router.include_router(users_router)
    api_v1_router.include_router(services_router)
    return api_v1_router


app = create_app()
