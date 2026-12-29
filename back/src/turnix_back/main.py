"""FastAPI application factory."""

from collections.abc import Sequence

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.params import Depends

from turnix_back.api.health import router as health_router
from turnix_back.api.v1.router import api_v1_router
from turnix_back.config import Settings

API_TITLE = "Turnix API"
# Version of the API contract (docs/contracts/openapi.yaml), not the deployed APP_VERSION.
API_CONTRACT_VERSION = "0.1.0"
# Relative server: the same contract applies to local, container and Cloud Run URLs.
API_SERVERS = [{"url": "/"}]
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
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_allowed_origins,
        allow_methods=CORS_ALLOWED_METHODS,
        allow_headers=CORS_ALLOWED_HEADERS,
        allow_credentials=False,
        max_age=CORS_MAX_AGE_SECONDS,
    )
    app.include_router(health_router)
    app.include_router(api_v1_router, dependencies=list(v1_dependencies))
    return app


app = create_app()
