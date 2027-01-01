"""services/service.py with an in-memory fake repository (no database, design D4)."""

from datetime import timedelta

import pytest

from tests.factories import (
    ANA_ID,
    JAN_1_09H,
    LUIS_EMAIL,
    LUIS_ID,
    LUIS_NAME,
    PEDIATRIA_ID,
    UCI_ID,
    URGENCIAS_ID,
    FakeServiceRepository,
    FakeTransaction,
    make_service,
    make_service_membership,
)
from turnix_back.core.errors import ValidationError
from turnix_back.services.schemas import ServiceResponse, ServiceRole
from turnix_back.services.service import ServiceService
from turnix_back.users.schemas import CurrentUser

ANA = CurrentUser(
    id=ANA_ID, name="Ana Pérez Ficticia", email="ana.perez@example.com", is_super_admin=True
)
LUIS = CurrentUser(id=LUIS_ID, name=LUIS_NAME, email=LUIS_EMAIL, is_super_admin=False)


def _repository() -> FakeServiceRepository:
    """Three active Services, one deactivated; Luis is admin in Pediatría, worker in
    Urgencias and member of the deactivated one."""
    return FakeServiceRepository(
        make_service(id=PEDIATRIA_ID, name="Pediatría Ficticia", created_at=JAN_1_09H),
        make_service(
            id=URGENCIAS_ID, name="Urgencias Ficticias", created_at=JAN_1_09H + timedelta(hours=1)
        ),
        make_service(id=UCI_ID, name="UCI Ficticia", created_at=JAN_1_09H + timedelta(hours=2)),
        make_service(name="Área Ficticia", is_active=False, created_at=JAN_1_09H),
        memberships=(
            make_service_membership(service_id=PEDIATRIA_ID, role=ServiceRole.ADMIN),
            make_service_membership(service_id=URGENCIAS_ID, role=ServiceRole.WORKER),
        ),
    )


def _names(services: list[ServiceResponse]) -> list[str]:
    return [service.name for service in services]


def test_create_service_stores_an_active_service_with_the_name() -> None:
    repository = FakeServiceRepository()

    ServiceService(repository, FakeTransaction()).create_service("Pediatría Ficticia")  # type: ignore[arg-type]

    (service,) = repository.services
    assert (service.name, service.is_active) == ("Pediatría Ficticia", True)


def test_create_service_commits_once() -> None:
    transaction = FakeTransaction()

    ServiceService(FakeServiceRepository(), transaction).create_service("UCI Ficticia")  # type: ignore[arg-type]

    assert (transaction.commits, transaction.rollbacks) == (1, 0)


def test_create_service_returns_id_name_and_created_at() -> None:
    repository = FakeServiceRepository()

    result = ServiceService(repository, FakeTransaction()).create_service("UCI Ficticia")  # type: ignore[arg-type]

    (service,) = repository.services
    assert result == ServiceResponse(id=service.id, name="UCI Ficticia", created_at=JAN_1_09H)


def test_create_service_normalizes_the_name() -> None:
    service = ServiceService(FakeServiceRepository(), FakeTransaction())  # type: ignore[arg-type]

    assert service.create_service("  Urgencias Ficticias  ").name == "Urgencias Ficticias"


def test_create_service_invalid_name_has_no_effect() -> None:
    repository, transaction = FakeServiceRepository(), FakeTransaction()

    with pytest.raises(ValidationError):
        ServiceService(repository, transaction).create_service("   ")  # type: ignore[arg-type]

    assert (repository.services, transaction.commits) == ([], 0)


def test_list_services_for_super_admin_returns_every_active_service() -> None:
    repository = _repository()

    result = ServiceService(repository, FakeTransaction()).list_services(ANA)  # type: ignore[arg-type]

    assert _names(result) == ["Pediatría Ficticia", "UCI Ficticia", "Urgencias Ficticias"]


def test_list_services_for_super_admin_does_not_query_by_user() -> None:
    repository = _repository()

    ServiceService(repository, FakeTransaction()).list_services(ANA)  # type: ignore[arg-type]

    assert repository.calls == ["list_active"]


def test_list_services_for_regular_user_queries_by_their_id() -> None:
    repository = _repository()

    ServiceService(repository, FakeTransaction()).list_services(LUIS)  # type: ignore[arg-type]

    assert repository.calls == [f"list_active_for_user:{LUIS_ID}"]


def test_list_services_for_regular_user_returns_only_their_services() -> None:
    result = ServiceService(_repository(), FakeTransaction()).list_services(LUIS)  # type: ignore[arg-type]

    assert [(s.id, s.name) for s in result] == [
        (PEDIATRIA_ID, "Pediatría Ficticia"),
        (URGENCIAS_ID, "Urgencias Ficticias"),
    ]


def test_list_services_without_memberships_is_empty() -> None:
    repository = _repository()
    repository.memberships = []

    assert ServiceService(repository, FakeTransaction()).list_services(LUIS) == []  # type: ignore[arg-type]


def test_list_services_returns_schemas_with_created_at() -> None:
    (first, *_) = ServiceService(_repository(), FakeTransaction()).list_services(ANA)  # type: ignore[arg-type]

    assert first == ServiceResponse(
        id=PEDIATRIA_ID, name="Pediatría Ficticia", created_at=JAN_1_09H
    )
