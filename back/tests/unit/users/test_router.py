"""users/router.py (`GET /api/v1/me`) on the real app with `dependency_overrides`.

No database and no Firebase: the verifier and the users service are replaced by fakes.
"""

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.factories import (
    ANA_TOKEN,
    UNKNOWN_TOKEN,
    FakeTokenVerifier,
    FakeTransaction,
    FakeUserRepository,
    make_user,
)
from turnix_back.core.security import get_token_verifier
from turnix_back.main import create_app
from turnix_back.users._models import User
from turnix_back.users.dependencies import get_user_service
from turnix_back.users.service import UserService

# back/tests/unit/users/test_router.py -> parents[4] is the repo root
ME_EXAMPLE = Path(__file__).resolve().parents[4] / "docs/contracts/examples/me-response.json"
PROBLEM_JSON = "application/problem+json"


def _client(*users: User) -> TestClient:
    app = create_app()
    service = UserService(FakeUserRepository(*users), FakeTransaction())  # type: ignore[arg-type]
    app.dependency_overrides[get_token_verifier] = FakeTokenVerifier
    app.dependency_overrides[get_user_service] = lambda: service
    return TestClient(app)


def _me(client: TestClient, token: str | None) -> Any:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return client.get("/api/v1/me", headers=headers)


@pytest.fixture(scope="module")
def openapi() -> dict[str, Any]:
    return create_app().openapi()


def test_me_returns_contract_example_for_super_admin() -> None:
    response = _me(_client(make_user()), ANA_TOKEN)

    assert response.status_code == 200
    assert response.json() == json.loads(ME_EXAMPLE.read_text(encoding="utf-8"))


def test_me_returns_only_name_email_and_role() -> None:
    response = _me(_client(make_user(is_super_admin=False)), ANA_TOKEN)

    assert response.json() == {
        "name": "Ana Pérez Ficticia",
        "email": "ana.perez@example.com",
        "is_super_admin": False,
    }


def test_me_without_token_is_401() -> None:
    response = _me(_client(make_user()), None)

    assert (response.status_code, response.headers["content-type"]) == (401, PROBLEM_JSON)


def test_me_with_invalid_token_is_401() -> None:
    response = _me(_client(make_user()), "token-caducado")

    assert response.status_code == 401


def test_me_unknown_uid_is_403() -> None:
    response = _me(_client(make_user()), UNKNOWN_TOKEN)

    assert (response.status_code, response.headers["content-type"]) == (403, PROBLEM_JSON)


def test_me_deactivated_user_is_403() -> None:
    response = _me(_client(make_user(is_active=False)), ANA_TOKEN)

    assert response.status_code == 403


def test_openapi_declares_get_me(openapi: dict[str, Any]) -> None:
    operation = openapi["paths"]["/api/v1/me"]["get"]

    assert operation["operationId"] == "getMe"
    assert operation["security"] == [{"bearerAuth": []}]


def test_openapi_get_me_returns_me_response(openapi: dict[str, Any]) -> None:
    content = openapi["paths"]["/api/v1/me"]["get"]["responses"]["200"]["content"]
    schema = openapi["components"]["schemas"]["MeResponse"]

    assert content["application/json"]["schema"] == {"$ref": "#/components/schemas/MeResponse"}
    assert (sorted(schema["properties"]), sorted(schema["required"])) == (
        ["email", "is_super_admin", "name"],
        ["email", "is_super_admin", "name"],
    )


@pytest.mark.parametrize("status", ["401", "403"])
def test_openapi_get_me_declares_problem_responses(openapi: dict[str, Any], status: str) -> None:
    response = openapi["paths"]["/api/v1/me"]["get"]["responses"][status]

    assert list(response["content"]) == [PROBLEM_JSON]


def test_openapi_declares_bearer_auth_scheme(openapi: dict[str, Any]) -> None:
    scheme = openapi["components"]["securitySchemes"]["bearerAuth"]

    assert (scheme["type"], scheme["scheme"], scheme["bearerFormat"]) == ("http", "bearer", "JWT")


def test_openapi_public_operations_have_no_security(openapi: dict[str, Any]) -> None:
    securities = [
        openapi["paths"]["/health"]["get"].get("security"),
        openapi["paths"]["/api/v1/ping"]["get"].get("security"),
    ]

    assert securities == [[], []]


def test_openapi_has_no_global_security(openapi: dict[str, Any]) -> None:
    assert "security" not in openapi
