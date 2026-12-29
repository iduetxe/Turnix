from fastapi import Depends, HTTPException, status
from fastapi.testclient import TestClient

from turnix_back.main import create_app


def _reject_unauthenticated() -> None:
    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED)


def test_v1_dependency_rejects_ping_but_not_health() -> None:
    client = TestClient(create_app(v1_dependencies=[Depends(_reject_unauthenticated)]))

    ping = client.get("/api/v1/ping")
    health = client.get("/health")

    assert (ping.status_code, health.status_code) == (401, 200)
