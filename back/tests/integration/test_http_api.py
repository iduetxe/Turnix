"""HTTP integration tests against the real app (create_app() without overrides).

Design D1: this change has no database, so integration tests exercise the full
HTTP stack (middleware + routers) through httpx + ASGITransport.
"""

from collections.abc import AsyncIterator

import httpx
import pytest

from turnix_back.main import create_app

pytestmark = pytest.mark.integration


@pytest.fixture
async def client() -> AsyncIterator[httpx.AsyncClient]:
    transport = httpx.ASGITransport(app=create_app())
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client


async def test_health_ok(client: httpx.AsyncClient) -> None:
    response = await client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_ping_ok(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/ping")

    assert response.status_code == 200
    body = response.json()
    assert body["message"] == "pong"
    assert isinstance(body["version"], str)
    assert body["version"]


async def test_cors_preflight_allowed(client: httpx.AsyncClient) -> None:
    response = await client.options(
        "/api/v1/ping",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "authorization" in response.headers["access-control-allow-headers"].lower()
