import importlib

import pytest
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.testclient import TestClient

from turnix_back.core.config import Settings
from turnix_back.main import create_app

WEB_APP = "https://turnix-dev-web.web.app"
FIREBASE_APP = "https://turnix-dev-web.firebaseapp.com"
EVIL = "https://evil.example.com"


def test_module_level_app_is_turnix_fastapi_instance() -> None:
    module = importlib.import_module("turnix_back.main")

    app = getattr(module, "app", None)

    assert isinstance(app, FastAPI)
    assert app.title == "Turnix API"


def _reject_unauthenticated() -> None:
    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED)


def test_v1_dependency_rejects_ping_but_not_health() -> None:
    client = TestClient(create_app(v1_dependencies=[Depends(_reject_unauthenticated)]))

    ping = client.get("/api/v1/ping")
    health = client.get("/health")

    assert (ping.status_code, health.status_code) == (401, 200)


@pytest.fixture
def deployed_client() -> TestClient:
    settings = Settings(cors_allowed_origins=[WEB_APP, FIREBASE_APP])
    return TestClient(create_app(settings))


def test_preflight_from_allowed_origin_allows_authorization(deployed_client: TestClient) -> None:
    response = deployed_client.options(
        "/api/v1/ping",
        headers={
            "Origin": WEB_APP,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == WEB_APP
    assert "authorization" in response.headers["access-control-allow-headers"].lower()


def test_simple_request_from_allowed_origin_echoes_origin(deployed_client: TestClient) -> None:
    response = deployed_client.get("/api/v1/ping", headers={"Origin": FIREBASE_APP})

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == FIREBASE_APP


def test_simple_request_from_disallowed_origin_has_no_allow_origin(
    deployed_client: TestClient,
) -> None:
    response = deployed_client.get("/api/v1/ping", headers={"Origin": EVIL})

    assert "access-control-allow-origin" not in response.headers


def test_preflight_from_disallowed_origin_returns_400(deployed_client: TestClient) -> None:
    response = deployed_client.options(
        "/api/v1/ping",
        headers={
            "Origin": EVIL,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_default_origins_allow_localhost_only(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CORS_ALLOWED_ORIGINS", raising=False)
    client = TestClient(create_app(Settings()))

    local = client.get("/api/v1/ping", headers={"Origin": "http://localhost:5173"})
    deployed = client.get("/api/v1/ping", headers={"Origin": WEB_APP})

    assert local.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "access-control-allow-origin" not in deployed.headers
