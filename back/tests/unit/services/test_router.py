"""services/router.py on the real app with `dependency_overrides` (design D1, D4, D5).

No database and no Firebase: the verifier, the users service and the services service
are built on in-memory fakes.
"""

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.factories import (
    ANA_TOKEN,
    JAN_1_09H,
    JAN_1_10H,
    LUIS_ID,
    LUIS_TOKEN,
    PEDIATRIA_ID,
    URGENCIAS_ID,
    FakeServiceRepository,
    FakeTokenVerifier,
    FakeTransaction,
    FakeUserRepository,
    make_luis,
    make_service,
    make_service_membership,
    make_user,
)
from turnix_back.core.security import get_token_verifier
from turnix_back.main import create_app
from turnix_back.services.dependencies import get_service_service
from turnix_back.services.schemas import ServiceResponse, ServiceRole
from turnix_back.services.service import ServiceService
from turnix_back.users.dependencies import get_user_service
from turnix_back.users.schemas import CurrentUser
from turnix_back.users.service import UserService

# back/tests/unit/services/test_router.py -> parents[4] is the repo root
EXAMPLES = Path(__file__).resolve().parents[4] / "docs/contracts/examples"
PROBLEM_JSON = "application/problem+json"
SERVICES_URL = "/api/v1/services"
ANA = {"Authorization": f"Bearer {ANA_TOKEN}"}
LUIS = {"Authorization": f"Bearer {LUIS_TOKEN}"}


def _example(name: str) -> Any:
    return json.loads((EXAMPLES / name).read_text(encoding="utf-8"))


class _Env:
    """Real app wired to fakes; `repository` records what the services service did."""

    def __init__(self, repository: FakeServiceRepository | None = None) -> None:
        self.repository = repository or FakeServiceRepository(next_ids=(PEDIATRIA_ID,))
        app = create_app()
        users = UserService(FakeUserRepository(make_user(), make_luis()), FakeTransaction())  # type: ignore[arg-type]
        services = ServiceService(self.repository, FakeTransaction())  # type: ignore[arg-type]
        app.dependency_overrides[get_token_verifier] = lambda: FakeTokenVerifier()
        app.dependency_overrides[get_user_service] = lambda: users
        app.dependency_overrides[get_service_service] = lambda: services
        self.client = TestClient(app)

    def post(self, body: object, headers: dict[str, str] | None = None) -> Any:
        return self.client.post(SERVICES_URL, json=body, headers=headers or {})

    def post_raw(self, content: str, headers: dict[str, str] | None = None) -> Any:
        return self.client.post(
            SERVICES_URL,
            content=content.encode(),
            headers={"Content-Type": "application/json", **(headers or {})},
        )


@pytest.fixture(scope="module")
def openapi() -> dict[str, Any]:
    return create_app().openapi()


# --- POST /api/v1/services -------------------------------------------------------------


def test_create_service_returns_201_with_contract_example() -> None:
    response = _Env().post({"name": "Pediatría Ficticia"}, ANA)

    assert response.status_code == 201
    assert response.json() == _example("service-response.json")


def test_create_service_accepts_100_characters() -> None:
    response = _Env().post({"name": "a" * 100}, ANA)

    assert (response.status_code, response.json()["name"]) == (201, "a" * 100)


def test_create_service_by_regular_user_is_403_and_service_is_not_called() -> None:
    env = _Env()

    response = env.post({"name": "UCI Ficticia"}, LUIS)

    assert (response.status_code, response.headers["content-type"]) == (403, PROBLEM_JSON)
    assert (response.json()["title"], env.repository.calls) == ("Acceso denegado", [])


def test_create_service_without_token_is_401() -> None:
    env = _Env()

    response = env.post({"name": "UCI Ficticia"})

    assert (response.status_code, env.repository.calls) == (401, [])


NAME_101 = "a" * 101
INVALID_BODIES = {
    "missing": ({}, "Este campo es obligatorio."),
    "blank": ({"name": "   "}, "El nombre no puede estar vacío."),
    "not-a-string": ({"name": 42}, "El valor no es válido."),
    "nul-character": (
        {"name": "UCI\u0000Ficticia"},
        "El nombre contiene caracteres no permitidos.",
    ),
    "newline": ({"name": "UCI\nFicticia"}, "El nombre contiene caracteres no permitidos."),
    "zero-width-space": ({"name": "​"}, "El nombre contiene caracteres no permitidos."),
    "too-long": ({"name": NAME_101}, "El nombre no puede superar los 100 caracteres."),
}


@pytest.mark.parametrize(
    ("body", "message"), list(INVALID_BODIES.values()), ids=list(INVALID_BODIES)
)
def test_create_service_invalid_name_is_422_problem_json(body: object, message: str) -> None:
    env = _Env()

    response = env.post(body, ANA)

    assert (response.status_code, response.headers["content-type"]) == (422, PROBLEM_JSON)
    assert response.json()["errors"] == [{"field": "name", "message": message}]
    assert env.repository.calls == []


def test_create_service_blank_name_matches_validation_example() -> None:
    response = _Env().post({"name": "   "}, ANA)

    assert response.json() == _example("validation-problem.json")


def test_create_service_422_detail_is_text_not_list() -> None:
    response = _Env().post({}, ANA)

    assert isinstance(response.json()["detail"], str)


def test_invalid_body_without_token_is_401_not_422() -> None:
    assert _Env().post({}).status_code == 401


def test_invalid_body_by_regular_user_is_403_not_422() -> None:
    assert _Env().post({"name": "   "}, LUIS).status_code == 403


def test_malformed_json_without_token_is_422_on_body() -> None:
    env = _Env()

    response = env.post_raw('{"name":')

    assert (response.status_code, response.json()["errors"]) == (
        422,
        [{"field": "body", "message": "El cuerpo no es un JSON válido."}],
    )
    assert env.repository.calls == []


# --- OpenAPI -----------------------------------------------------------------------------


def test_openapi_version_is_0_3_0(openapi: dict[str, Any]) -> None:
    assert openapi["info"]["version"] == "0.3.0"


def test_openapi_declares_create_service_with_bearer_auth(openapi: dict[str, Any]) -> None:
    operation = openapi["paths"][SERVICES_URL]["post"]

    assert (operation["operationId"], operation["security"]) == (
        "createService",
        [{"bearerAuth": []}],
    )
    assert sorted(operation["responses"]) == ["201", "401", "403", "422"]


def test_openapi_create_service_request_and_response_schemas(openapi: dict[str, Any]) -> None:
    operation = openapi["paths"][SERVICES_URL]["post"]
    schemas = openapi["components"]["schemas"]
    request_ref = operation["requestBody"]["content"]["application/json"]["schema"]["$ref"]
    response_ref = operation["responses"]["201"]["content"]["application/json"]["schema"]["$ref"]

    request = schemas[request_ref.rsplit("/", 1)[1]]
    response = schemas[response_ref.rsplit("/", 1)[1]]
    assert (request["required"], sorted(response["required"])) == (
        ["name"],
        ["created_at", "id", "name"],
    )


def test_openapi_create_service_422_is_problem_json_with_errors(openapi: dict[str, Any]) -> None:
    response = openapi["paths"][SERVICES_URL]["post"]["responses"]["422"]
    schema = response["content"][PROBLEM_JSON]["schema"]

    assert list(response["content"]) == [PROBLEM_JSON]
    assert {"title", "status", "errors"} <= set(schema["required"])
    assert set(schema["properties"]["errors"]["items"]["properties"]) == {"field", "message"}


def test_openapi_has_no_default_validation_schema_nor_defs(openapi: dict[str, Any]) -> None:
    rendered = json.dumps(openapi)

    assert ("HTTPValidationError" in rendered, "#/$defs/" in rendered) == (False, False)


@pytest.mark.parametrize("status", ["401", "403"])
def test_openapi_get_me_errors_have_no_errors_field(openapi: dict[str, Any], status: str) -> None:
    response = openapi["paths"]["/api/v1/me"]["get"]["responses"][status]
    schema = response["content"][PROBLEM_JSON]["schema"]

    assert "errors" not in schema["properties"]


def test_openapi_public_operations_have_no_security(openapi: dict[str, Any]) -> None:
    securities = [
        openapi["paths"]["/health"]["get"].get("security"),
        openapi["paths"]["/api/v1/ping"]["get"].get("security"),
    ]

    assert securities == [[], []]


# --- GET /api/v1/services --------------------------------------------------------------


def _listing_repository() -> FakeServiceRepository:
    """The two Services of the contract example, Luis member of both."""
    return FakeServiceRepository(
        make_service(id=URGENCIAS_ID, name="Urgencias Ficticias", created_at=JAN_1_10H),
        make_service(id=PEDIATRIA_ID, name="Pediatría Ficticia", created_at=JAN_1_09H),
        memberships=(
            make_service_membership(service_id=PEDIATRIA_ID, role=ServiceRole.ADMIN),
            make_service_membership(service_id=URGENCIAS_ID, role=ServiceRole.WORKER),
        ),
    )


def test_list_services_returns_200_with_contract_example() -> None:
    response = _Env(_listing_repository()).client.get(SERVICES_URL, headers=LUIS)

    assert response.status_code == 200
    assert response.json() == _example("service-list-response.json")


def test_list_services_items_have_exactly_id_name_and_created_at() -> None:
    response = _Env(_listing_repository()).client.get(SERVICES_URL, headers=ANA)

    assert [sorted(item) for item in response.json()["items"]] == [
        ["created_at", "id", "name"],
        ["created_at", "id", "name"],
    ]


def test_list_services_without_token_is_401() -> None:
    env = _Env(_listing_repository())

    response = env.client.get(SERVICES_URL)

    assert (response.status_code, env.repository.calls) == (401, [])


def test_list_services_passes_the_authenticated_user_to_the_service() -> None:
    env = _Env(_listing_repository())
    received: list[CurrentUser] = []

    class _SpyService:
        def list_services(self, user: CurrentUser) -> list[ServiceResponse]:
            received.append(user)
            return []

    env.client.app.dependency_overrides[get_service_service] = _SpyService  # type: ignore[attr-defined]

    env.client.get(SERVICES_URL, headers=LUIS)

    assert [(user.id, user.is_super_admin) for user in received] == [(LUIS_ID, False)]


def test_openapi_declares_list_services_with_bearer_auth(openapi: dict[str, Any]) -> None:
    operation = openapi["paths"][SERVICES_URL]["get"]

    assert (operation["operationId"], operation["security"]) == (
        "listServices",
        [{"bearerAuth": []}],
    )
    assert sorted(operation["responses"]) == ["200", "401", "403"]


def test_openapi_list_services_returns_items_of_services(openapi: dict[str, Any]) -> None:
    schemas = openapi["components"]["schemas"]
    content = openapi["paths"][SERVICES_URL]["get"]["responses"]["200"]["content"]
    listing = schemas[content["application/json"]["schema"]["$ref"].rsplit("/", 1)[1]]
    item_ref = listing["properties"]["items"]["items"]["$ref"]

    assert listing["required"] == ["items"]
    assert sorted(schemas[item_ref.rsplit("/", 1)[1]]["required"]) == ["created_at", "id", "name"]
