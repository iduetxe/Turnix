from importlib.metadata import version

from fastapi.testclient import TestClient

from turnix_back.core.config import Settings
from turnix_back.main import create_app


def test_health_returns_ok_status() -> None:
    client = TestClient(create_app())

    response = client.get("/health")

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/json"
    assert response.json() == {"status": "ok"}


def test_ping_returns_configured_app_version() -> None:
    client = TestClient(create_app(Settings(app_version="3f2c1ab")))

    response = client.get("/api/v1/ping")

    assert response.status_code == 200
    assert response.json() == {"message": "pong", "version": "3f2c1ab"}


def test_ping_returns_package_version_when_app_version_unset() -> None:
    client = TestClient(create_app(Settings(app_version=None)))

    response = client.get("/api/v1/ping")

    assert response.status_code == 200
    assert response.json() == {"message": "pong", "version": version("turnix-back")}


def test_ping_rejects_post_with_405() -> None:
    client = TestClient(create_app())

    response = client.post("/api/v1/ping")

    assert response.status_code == 405


def test_unknown_route_under_v1_prefix_returns_404() -> None:
    client = TestClient(create_app())

    response = client.get("/api/v1/no-existe")

    assert response.status_code == 404
