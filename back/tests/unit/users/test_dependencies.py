"""users/dependencies (get_current_user, get_current_super_admin).

With a fake verifier and repository (no DB, no Firebase).
"""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.factories import (
    ANA_TOKEN,
    LUIS_TOKEN,
    UNKNOWN_TOKEN,
    FakeTokenVerifier,
    FakeTransaction,
    FakeUserRepository,
    make_luis,
    make_user,
)
from turnix_back.core.errors import ForbiddenError, register_error_handlers
from turnix_back.core.security import get_token_verifier
from turnix_back.users._models import User
from turnix_back.users.dependencies import CurrentUserDep, SuperAdminDep, get_user_service
from turnix_back.users.exceptions import SuperAdminRequiredError
from turnix_back.users.service import UserService


def _client(*users: User) -> TestClient:
    app = FastAPI()
    register_error_handlers(app)

    @app.get("/whoami")
    def whoami(user: CurrentUserDep) -> dict[str, str]:
        return {"email": user.email}

    service = UserService(FakeUserRepository(*users), FakeTransaction())  # type: ignore[arg-type]
    app.dependency_overrides[get_token_verifier] = FakeTokenVerifier
    app.dependency_overrides[get_user_service] = lambda: service
    return TestClient(app)


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_missing_header_is_401_with_www_authenticate() -> None:
    response = _client(make_user()).get("/whoami")

    assert (response.status_code, response.headers.get("www-authenticate")) == (401, "Bearer")


def test_invalid_token_is_401() -> None:
    response = _client(make_user()).get("/whoami", headers=_bearer("no-es-un-jwt"))

    assert (response.status_code, response.headers.get("www-authenticate")) == (401, "Bearer")


@pytest.mark.parametrize("header", [f"Basic {ANA_TOKEN}", "Bearer", ANA_TOKEN])
def test_non_bearer_authorization_is_401(header: str) -> None:
    response = _client(make_user()).get("/whoami", headers={"Authorization": header})

    assert response.status_code == 401


def test_unknown_uid_is_403() -> None:
    response = _client(make_user()).get("/whoami", headers=_bearer(UNKNOWN_TOKEN))

    assert response.status_code == 403


def test_deactivated_user_is_403() -> None:
    response = _client(make_user(is_active=False)).get("/whoami", headers=_bearer(ANA_TOKEN))

    assert response.status_code == 403


def test_active_user_is_returned() -> None:
    response = _client(make_user()).get("/whoami", headers=_bearer(ANA_TOKEN))

    assert (response.status_code, response.json()) == (200, {"email": "ana.perez@example.com"})


def test_errors_are_problem_json() -> None:
    response = _client(make_user()).get("/whoami")

    assert response.headers["content-type"] == "application/problem+json"


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer no-es-un-jwt"}])
def test_401_is_decided_before_touching_the_database(headers: dict[str, str]) -> None:
    client = _client(make_user())

    def no_database() -> UserService:
        raise AssertionError("the users service must not be built without a valid token")

    client.app.dependency_overrides[get_user_service] = no_database  # type: ignore[attr-defined]

    assert client.get("/whoami", headers=headers).status_code == 401


# --- get_current_super_admin (design D4 of back-services-crud) -----------------------


def _super_admin_client(*users: User) -> TestClient:
    app = FastAPI()
    register_error_handlers(app)

    @app.get("/admin-only")
    def admin_only(user: SuperAdminDep) -> dict[str, str]:
        return {"email": user.email}

    service = UserService(FakeUserRepository(*users), FakeTransaction())  # type: ignore[arg-type]
    app.dependency_overrides[get_token_verifier] = FakeTokenVerifier
    app.dependency_overrides[get_user_service] = lambda: service
    return TestClient(app)


def test_super_admin_dependency_returns_active_super_admin() -> None:
    response = _super_admin_client(make_user()).get("/admin-only", headers=_bearer(ANA_TOKEN))

    assert (response.status_code, response.json()) == (200, {"email": "ana.perez@example.com"})


def test_super_admin_dependency_rejects_regular_user_with_403() -> None:
    response = _super_admin_client(make_luis()).get("/admin-only", headers=_bearer(LUIS_TOKEN))

    assert (response.status_code, response.headers["content-type"]) == (
        403,
        "application/problem+json",
    )
    assert (response.json()["title"], response.json()["detail"]) == (
        "Acceso denegado",
        "Esta operación está reservada a superadministradores.",
    )


def test_super_admin_dependency_without_header_is_401() -> None:
    response = _super_admin_client(make_user()).get("/admin-only")

    assert response.status_code == 401


def test_super_admin_dependency_unknown_uid_is_403() -> None:
    response = _super_admin_client(make_user()).get("/admin-only", headers=_bearer(UNKNOWN_TOKEN))

    assert response.status_code == 403


def test_super_admin_dependency_deactivated_super_admin_is_403() -> None:
    client = _super_admin_client(make_user(is_active=False))

    assert client.get("/admin-only", headers=_bearer(ANA_TOKEN)).status_code == 403


def test_super_admin_required_error_is_forbidden() -> None:
    assert issubclass(SuperAdminRequiredError, ForbiddenError)
