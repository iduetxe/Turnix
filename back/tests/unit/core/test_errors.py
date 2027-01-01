import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from turnix_back.core.errors import (
    AppError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
    ValidationError,
    register_error_handlers,
)
from turnix_back.main import create_app

PROBLEM_JSON = "application/problem+json"


def _client_raising(error: AppError) -> TestClient:
    app = FastAPI()
    register_error_handlers(app)

    @app.get("/boom")
    def boom() -> None:
        raise error

    return TestClient(app)


@pytest.mark.parametrize(
    ("error", "status", "title"),
    [
        (UnauthorizedError(), 401, "No autenticado"),
        (ForbiddenError(), 403, "Acceso denegado"),
        (NotFoundError(), 404, "Recurso no encontrado"),
        (ConflictError(), 409, "Conflicto con el estado actual"),
        (ValidationError(), 422, "Datos no válidos"),
    ],
)
def test_base_error_returns_problem_json_with_spanish_title(
    error: AppError, status: int, title: str
) -> None:
    response = _client_raising(error).get("/boom")

    assert response.status_code == status
    assert response.headers["content-type"] == PROBLEM_JSON
    assert response.json() == {"type": "about:blank", "title": title, "status": status}


def test_unauthorized_error_sets_www_authenticate_bearer() -> None:
    response = _client_raising(UnauthorizedError()).get("/boom")

    assert response.headers["www-authenticate"] == "Bearer"


def test_non_unauthorized_error_has_no_www_authenticate() -> None:
    response = _client_raising(ForbiddenError()).get("/boom")

    assert "www-authenticate" not in response.headers


def test_error_detail_is_included_when_given() -> None:
    response = _client_raising(ConflictError("El email ya existe.")).get("/boom")

    assert response.json()["detail"] == "El email ya existe."


def test_module_error_subclass_uses_base_mapping() -> None:
    class UserNotFoundError(NotFoundError):
        pass

    response = _client_raising(UserNotFoundError()).get("/boom")

    assert (response.status_code, response.json()["title"]) == (404, "Recurso no encontrado")


def test_create_app_registers_error_handlers() -> None:
    app = create_app()

    @app.get("/api/v1/_boom")
    def boom() -> None:
        raise ForbiddenError

    response = TestClient(app).get("/api/v1/_boom")

    assert (response.status_code, response.headers["content-type"]) == (403, PROBLEM_JSON)
