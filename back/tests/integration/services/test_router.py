"""`/api/v1/services` through the real app and the local `db-test` PostgreSQL.

router -> dependencies -> service -> repository -> PostgreSQL. Only the token verifier
is fake (no Firebase); the session is the test's rolled-back one.
"""

import uuid
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from tests.factories import (
    ANA_ID,
    ANA_TOKEN,
    JAN_1_09H,
    JAN_1_10H,
    LUIS_ID,
    LUIS_TOKEN,
    PEDIATRIA_ID,
    FakeTokenVerifier,
    make_luis,
    make_service,
    make_service_membership,
    make_user,
)
from turnix_back.core.database import get_session
from turnix_back.core.security import get_token_verifier
from turnix_back.main import create_app
from turnix_back.services._models import Service, ServiceMembership
from turnix_back.services.schemas import ServiceRole

pytestmark = pytest.mark.integration

SERVICES_URL = "/api/v1/services"
ANA = {"Authorization": f"Bearer {ANA_TOKEN}"}
LUIS = {"Authorization": f"Bearer {LUIS_TOKEN}"}


@pytest.fixture
async def client(db_session: Session) -> AsyncIterator[httpx.AsyncClient]:
    app = create_app()

    def test_session() -> Iterator[Session]:
        yield db_session

    app.dependency_overrides[get_session] = test_session
    app.dependency_overrides[get_token_verifier] = lambda: FakeTokenVerifier()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client


@pytest.fixture
def users(db_session: Session) -> None:
    """Ana (super admin, no memberships) and Luis (regular user)."""
    db_session.add_all([make_user(), make_luis()])
    db_session.flush()


def _count_services(session: Session) -> int:
    return session.scalar(select(func.count()).select_from(Service)) or 0


def _luis_member_of_pediatria(session: Session, role: ServiceRole) -> None:
    session.add(make_service(id=PEDIATRIA_ID, name="Pediatría Ficticia"))
    session.flush()
    session.add(make_service_membership(service_id=PEDIATRIA_ID, role=role))
    session.flush()


# --- POST /api/v1/services -------------------------------------------------------------


@pytest.mark.usefixtures("users")
async def test_create_service_stores_an_active_service(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    response = await client.post(SERVICES_URL, json={"name": "Pediatría Ficticia"}, headers=ANA)

    body = response.json()
    stored = db_session.get(Service, uuid.UUID(body["id"]))
    assert response.status_code == 201
    assert stored is not None
    assert (stored.name, stored.is_active, body["name"]) == (
        "Pediatría Ficticia",
        True,
        "Pediatría Ficticia",
    )
    assert body["created_at"].endswith("Z")
    assert datetime.fromisoformat(body["created_at"]).utcoffset() == UTC.utcoffset(None)


@pytest.mark.usefixtures("users")
async def test_create_service_stores_name_without_outer_spaces(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    response = await client.post(
        SERVICES_URL, json={"name": "  Urgencias Ficticias  "}, headers=ANA
    )

    stored = db_session.get(Service, uuid.UUID(response.json()["id"]))
    assert (response.status_code, response.json()["name"]) == (201, "Urgencias Ficticias")
    assert stored is not None
    assert stored.name == "Urgencias Ficticias"


@pytest.mark.usefixtures("users")
async def test_create_service_with_repeated_name_gets_another_id(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    first = await client.post(SERVICES_URL, json={"name": "Pediatría Ficticia"}, headers=ANA)
    second = await client.post(SERVICES_URL, json={"name": "Pediatría Ficticia"}, headers=ANA)

    names = db_session.scalars(select(Service.name)).all()
    assert (first.status_code, second.status_code) == (201, 201)
    assert first.json()["id"] != second.json()["id"]
    assert names == ["Pediatría Ficticia", "Pediatría Ficticia"]


@pytest.mark.usefixtures("users")
@pytest.mark.parametrize("role", [ServiceRole.ADMIN, ServiceRole.WORKER])
async def test_create_service_by_service_member_is_403_without_new_rows(
    client: httpx.AsyncClient, db_session: Session, role: ServiceRole
) -> None:
    _luis_member_of_pediatria(db_session, role)

    response = await client.post(SERVICES_URL, json={"name": "UCI Ficticia"}, headers=LUIS)

    assert (response.status_code, response.headers["content-type"]) == (
        403,
        "application/problem+json",
    )
    assert (response.json()["title"], _count_services(db_session)) == ("Acceso denegado", 1)


@pytest.mark.usefixtures("users")
async def test_create_service_without_token_is_401_without_new_rows(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    response = await client.post(SERVICES_URL, json={"name": "UCI Ficticia"})

    assert (response.status_code, _count_services(db_session)) == (401, 0)


@pytest.mark.usefixtures("users")
@pytest.mark.parametrize(
    ("name", "message"),
    [
        ("   ", "El nombre no puede estar vacío."),
        ("UCI\u0000Ficticia", "El nombre contiene caracteres no permitidos."),
    ],
    ids=["blank", "nul-character"],
)
async def test_create_service_invalid_name_is_422_without_new_rows(
    client: httpx.AsyncClient, db_session: Session, name: str, message: str
) -> None:
    response = await client.post(SERVICES_URL, json={"name": name}, headers=ANA)

    assert (response.status_code, response.json()["errors"]) == (
        422,
        [{"field": "name", "message": message}],
    )
    assert _count_services(db_session) == 0


@pytest.mark.usefixtures("users")
async def test_create_service_malformed_json_is_422_on_body_without_new_rows(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    response = await client.post(
        SERVICES_URL,
        content=b'{"name":',
        headers={**ANA, "Content-Type": "application/json"},
    )

    assert (response.status_code, response.json()["errors"]) == (
        422,
        [{"field": "body", "message": "El cuerpo no es un JSON válido."}],
    )
    assert _count_services(db_session) == 0


# --- GET /api/v1/services --------------------------------------------------------------


@pytest.mark.usefixtures("users")
async def test_create_service_appears_in_the_listing(client: httpx.AsyncClient) -> None:
    created = await client.post(SERVICES_URL, json={"name": "Pediatría Ficticia"}, headers=ANA)

    listing = await client.get(SERVICES_URL, headers=ANA)

    assert created.json() in listing.json()["items"]


@pytest.fixture
def catalogue(db_session: Session, users: None) -> dict[str, Service]:
    """Pediatría, UCI and Urgencias (active). Luis: admin in Pediatría, worker in
    Urgencias; UCI only has a membership of another user (Ana, as a regular member)."""
    services = {
        "pediatria": make_service(name="Pediatría Ficticia", created_at=JAN_1_09H),
        "uci": make_service(name="UCI Ficticia", created_at=JAN_1_09H),
        "urgencias": make_service(name="Urgencias Ficticias", created_at=JAN_1_09H),
    }
    db_session.add_all(services.values())
    db_session.flush()
    db_session.add_all(
        [
            make_service_membership(service_id=services["pediatria"].id, role=ServiceRole.ADMIN),
            make_service_membership(service_id=services["urgencias"].id, role=ServiceRole.WORKER),
            make_service_membership(
                user_id=ANA_ID, service_id=services["uci"].id, role=ServiceRole.ADMIN
            ),
        ]
    )
    db_session.flush()
    return services


def _names(response: httpx.Response) -> list[str]:
    return [item["name"] for item in response.json()["items"]]


def _membership(session: Session, user_id: uuid.UUID, service: Service) -> ServiceMembership:
    membership = session.get(ServiceMembership, (user_id, service.id))
    assert membership is not None
    return membership


@pytest.mark.usefixtures("catalogue")
async def test_super_admin_without_memberships_lists_every_active_service(
    client: httpx.AsyncClient,
) -> None:
    response = await client.get(SERVICES_URL, headers=ANA)

    assert (response.status_code, _names(response)) == (
        200,
        ["Pediatría Ficticia", "UCI Ficticia", "Urgencias Ficticias"],
    )


async def test_user_lists_exactly_the_services_they_belong_to(
    client: httpx.AsyncClient, catalogue: dict[str, Service]
) -> None:
    response = await client.get(SERVICES_URL, headers=LUIS)

    assert (response.status_code, _names(response)) == (
        200,
        ["Pediatría Ficticia", "Urgencias Ficticias"],
    )
    uci = catalogue["uci"]
    assert str(uci.id) not in response.text
    assert uci.name not in response.text


@pytest.mark.usefixtures("users")
async def test_user_without_memberships_gets_empty_items(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    db_session.add(make_service(name="Pediatría Ficticia"))
    db_session.flush()

    response = await client.get(SERVICES_URL, headers=LUIS)

    assert (response.status_code, response.json()) == (200, {"items": []})


async def test_list_without_token_is_401(client: httpx.AsyncClient) -> None:
    response = await client.get(SERVICES_URL)

    assert response.status_code == 401


async def test_deactivated_membership_is_not_listed(
    client: httpx.AsyncClient, db_session: Session, catalogue: dict[str, Service]
) -> None:
    _membership(db_session, LUIS_ID, catalogue["urgencias"]).is_active = False
    db_session.flush()

    response = await client.get(SERVICES_URL, headers=LUIS)

    assert _names(response) == ["Pediatría Ficticia"]


async def test_revoked_membership_takes_effect_with_the_same_token(
    client: httpx.AsyncClient, db_session: Session, catalogue: dict[str, Service]
) -> None:
    before = await client.get(SERVICES_URL, headers=LUIS)

    _membership(db_session, LUIS_ID, catalogue["pediatria"]).is_active = False
    db_session.flush()
    after = await client.get(SERVICES_URL, headers=LUIS)

    assert "Pediatría Ficticia" in _names(before)
    assert "Pediatría Ficticia" not in _names(after)


async def test_deactivated_user_with_active_membership_is_403(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    db_session.add(make_luis(is_active=False))
    db_session.add(make_service(id=PEDIATRIA_ID, name="Pediatría Ficticia"))
    db_session.flush()
    db_session.add(make_service_membership(service_id=PEDIATRIA_ID))
    db_session.flush()

    response = await client.get(SERVICES_URL, headers=LUIS)

    assert response.status_code == 403


@pytest.mark.parametrize("headers", [LUIS, ANA], ids=["luis", "super-admin"])
async def test_deactivated_service_is_not_listed(
    client: httpx.AsyncClient,
    db_session: Session,
    catalogue: dict[str, Service],
    headers: dict[str, str],
) -> None:
    uci = catalogue["uci"]
    db_session.add(make_service_membership(service_id=uci.id, role=ServiceRole.WORKER))
    uci.is_active = False
    db_session.flush()

    response = await client.get(SERVICES_URL, headers=headers)

    assert "UCI Ficticia" not in _names(response)


@pytest.mark.usefixtures("users")
async def test_listing_orders_by_name_ignoring_case(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    for hours, name in enumerate(["urgencias Ficticias", "Pediatría Ficticia", "UCI Ficticia"]):
        db_session.add(make_service(name=name, created_at=JAN_1_09H + timedelta(hours=hours)))
    db_session.flush()

    response = await client.get(SERVICES_URL, headers=ANA)

    assert _names(response) == ["Pediatría Ficticia", "UCI Ficticia", "urgencias Ficticias"]


@pytest.mark.usefixtures("users")
async def test_listing_puts_accented_name_first(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    # Depends on the database collation (en_US.UTF-8 in db-test and Cloud SQL; design D4).
    for name in ["Pediatría Ficticia", "Área Ficticia", "Urgencias Ficticias"]:
        db_session.add(make_service(name=name))
    db_session.flush()

    response = await client.get(SERVICES_URL, headers=ANA)

    assert _names(response) == ["Área Ficticia", "Pediatría Ficticia", "Urgencias Ficticias"]


@pytest.mark.usefixtures("users")
async def test_listing_orders_repeated_names_by_creation(
    client: httpx.AsyncClient, db_session: Session
) -> None:
    at_ten = make_service(created_at=JAN_1_10H)
    at_nine = make_service(created_at=JAN_1_09H)
    db_session.add_all([at_ten, at_nine])
    db_session.flush()

    response = await client.get(SERVICES_URL, headers=ANA)

    assert [item["id"] for item in response.json()["items"]] == [str(at_nine.id), str(at_ten.id)]
    assert [item["created_at"] for item in response.json()["items"]] == [
        "2027-01-01T09:00:00Z",
        "2027-01-01T10:00:00Z",
    ]


@pytest.mark.usefixtures("catalogue")
async def test_listing_items_have_exactly_id_name_and_created_at(
    client: httpx.AsyncClient,
) -> None:
    response = await client.get(SERVICES_URL, headers=LUIS)

    assert {tuple(sorted(item)) for item in response.json()["items"]} == {
        ("created_at", "id", "name")
    }
