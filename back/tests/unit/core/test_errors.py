import json
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from turnix_back.core.errors import (
    AppError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
    ValidationError,
    problem_responses,
    register_error_handlers,
)
from turnix_back.core.types import PersonName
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


# --- 422 in application/problem+json (design D5) -------------------------------------


class _Payload(BaseModel):
    name: PersonName


def _validation_app() -> FastAPI:
    app = FastAPI()
    register_error_handlers(app)

    @app.post("/things", responses=problem_responses(ValidationError))
    def create_thing(payload: _Payload) -> dict[str, str]:
        return {"name": payload.name}

    @app.get("/things", responses=problem_responses(ValidationError))
    def list_things(limit: int = 10) -> dict[str, int]:
        return {"limit": limit}

    @app.post("/reject")
    def reject() -> None:
        raise ValidationError("La operación no es válida.")

    return app


@pytest.fixture(scope="module")
def validation_client() -> TestClient:
    return TestClient(_validation_app())


def _post_json(client: TestClient, content: str) -> Any:
    return client.post(
        "/things", content=content.encode(), headers={"Content-Type": "application/json"}
    )


VALIDATION_CASES = {
    "missing": ("{}", [{"field": "name", "message": "Este campo es obligatorio."}]),
    "core-rule": (
        '{"name": "   "}',
        [{"field": "name", "message": "El nombre no puede estar vacío."}],
    ),
    "wrong-type": ('{"name": 42}', [{"field": "name", "message": "El valor no es válido."}]),
    "not-json": ('{"name":', [{"field": "body", "message": "El cuerpo no es un JSON válido."}]),
}


@pytest.mark.parametrize(
    ("content", "errors"), list(VALIDATION_CASES.values()), ids=list(VALIDATION_CASES)
)
def test_request_validation_error_lists_field_errors_in_spanish(
    validation_client: TestClient, content: str, errors: list[dict[str, str]]
) -> None:
    response = _post_json(validation_client, content)

    assert (response.status_code, response.json()["errors"]) == (422, errors)


def test_query_parameter_error_is_prefixed_with_query(validation_client: TestClient) -> None:
    response = validation_client.get("/things", params={"limit": "abc"})

    assert (response.status_code, response.json()["errors"]) == (
        422,
        [{"field": "query.limit", "message": "El valor no es válido."}],
    )


def test_core_rule_message_has_no_value_error_prefix(validation_client: TestClient) -> None:
    response = _post_json(validation_client, '{"name": ""}')

    assert "Value error" not in response.json()["errors"][0]["message"]


@pytest.mark.parametrize(
    "request_args",
    [
        *[("POST", "/things", content) for content, _ in VALIDATION_CASES.values()],
        ("GET", "/things?limit=abc", None),
    ],
)
def test_request_validation_error_is_problem_json(
    validation_client: TestClient, request_args: tuple[str, str, str | None]
) -> None:
    method, url, content = request_args
    response = validation_client.request(
        method,
        url,
        content=content.encode() if content is not None else None,
        headers={"Content-Type": "application/json"},
    )
    body = response.json()

    assert response.headers["content-type"] == PROBLEM_JSON
    assert (body["type"], body["title"], body["status"]) == ("about:blank", "Datos no válidos", 422)
    assert isinstance(body["detail"], str)


def test_request_validation_error_detail_asks_to_review_the_data(
    validation_client: TestClient,
) -> None:
    response = _post_json(validation_client, "{}")

    assert response.json()["detail"] == "Revisa los datos enviados."


def test_validation_error_raised_by_a_route_has_detail_and_no_field_errors(
    validation_client: TestClient,
) -> None:
    response = validation_client.post("/reject")

    assert (response.status_code, response.headers["content-type"]) == (422, PROBLEM_JSON)
    assert response.json() == {
        "type": "about:blank",
        "title": "Datos no válidos",
        "status": 422,
        "detail": "La operación no es válida.",
        "errors": [],
    }


def test_validation_error_without_message_still_has_detail_and_errors() -> None:
    response = _client_raising(ValidationError()).get("/boom")

    body = response.json()
    assert (isinstance(body["detail"], str), body["errors"]) == (True, [])


@pytest.mark.parametrize(
    "error",
    [UnauthorizedError("x"), ForbiddenError("x"), NotFoundError("x"), ConflictError("x")],
)
def test_non_validation_errors_have_no_errors_field(error: AppError) -> None:
    response = _client_raising(error).get("/boom")

    assert "errors" not in response.json()


@pytest.fixture(scope="module")
def validation_openapi() -> dict[str, Any]:
    return _validation_app().openapi()


def test_openapi_declares_422_as_problem_json_with_errors(
    validation_openapi: dict[str, Any],
) -> None:
    response = validation_openapi["paths"]["/things"]["post"]["responses"]["422"]
    schema = response["content"][PROBLEM_JSON]["schema"]

    assert list(response["content"]) == [PROBLEM_JSON]
    assert {"title", "status", "errors"} <= set(schema["required"])
    assert set(schema["properties"]["errors"]["items"]["properties"]) == {"field", "message"}


def test_openapi_has_no_default_validation_error_schema(
    validation_openapi: dict[str, Any],
) -> None:
    rendered = json.dumps(validation_openapi)

    assert ("HTTPValidationError" in rendered, "#/$defs/" in rendered) == (False, False)


def test_problem_responses_keep_problem_details_schema_for_other_errors() -> None:
    responses = problem_responses(UnauthorizedError, ForbiddenError)

    for status in (401, 403):
        schema = responses[status]["content"][PROBLEM_JSON]["schema"]
        assert "errors" not in schema["properties"]
