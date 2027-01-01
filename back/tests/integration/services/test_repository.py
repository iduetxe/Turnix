"""services/_repository.py against the local `db-test` PostgreSQL (design D4 and D6)."""

from datetime import timedelta

import pytest
from sqlalchemy.orm import Session

from tests.factories import (
    ANA_ID,
    JAN_1_09H,
    LUIS_ID,
    make_luis,
    make_service,
    make_service_membership,
    make_user,
)
from turnix_back.services._models import Service
from turnix_back.services._repository import ServiceRepository
from turnix_back.services.schemas import ServiceRole

pytestmark = pytest.mark.integration


@pytest.fixture
def repository(db_session: Session) -> ServiceRepository:
    return ServiceRepository(db_session)


def _add_services(repository: ServiceRepository, *names: str) -> list[Service]:
    """Services created one hour apart, in the given order."""
    services = []
    for hours, name in enumerate(names):
        service = make_service(name=name, created_at=JAN_1_09H + timedelta(hours=hours))
        repository.add(service)
        services.append(service)
    return services


def _names(services: list[Service]) -> list[str]:
    return [service.name for service in services]


def test_add_persists_service(repository: ServiceRepository, db_session: Session) -> None:
    (service,) = _add_services(repository, "Pediatría Ficticia")
    db_session.expire_all()

    assert db_session.get(Service, service.id) is not None


def test_list_active_orders_by_name_ignoring_case(repository: ServiceRepository) -> None:
    _add_services(repository, "urgencias Ficticias", "Pediatría Ficticia", "UCI Ficticia")

    assert _names(repository.list_active()) == [
        "Pediatría Ficticia",
        "UCI Ficticia",
        "urgencias Ficticias",
    ]


def test_list_active_puts_accented_letter_with_its_base_letter(
    repository: ServiceRepository,
) -> None:
    # Depends on the database collation (en_US.UTF-8 in db-test and Cloud SQL; design D4).
    _add_services(repository, "Pediatría Ficticia", "Área Ficticia", "Urgencias Ficticias")

    assert _names(repository.list_active()) == [
        "Área Ficticia",
        "Pediatría Ficticia",
        "Urgencias Ficticias",
    ]


def test_list_active_orders_repeated_names_by_creation(repository: ServiceRepository) -> None:
    later = make_service(created_at=JAN_1_09H + timedelta(hours=1))
    earlier = make_service(created_at=JAN_1_09H)
    repository.add(later)
    repository.add(earlier)

    assert [service.id for service in repository.list_active()] == [earlier.id, later.id]


def test_list_active_skips_deactivated_services(repository: ServiceRepository) -> None:
    _add_services(repository, "Pediatría Ficticia")
    repository.add(make_service(name="UCI Ficticia", is_active=False))

    assert _names(repository.list_active()) == ["Pediatría Ficticia"]


@pytest.fixture
def memberships(repository: ServiceRepository, db_session: Session) -> None:
    """Luis: admin in Pediatría, worker in Urgencias, deactivated membership in UCI and
    active membership in the deactivated Área. Ana (not super admin): only UCI."""
    db_session.add_all([make_luis(), make_user(is_super_admin=False)])
    db_session.flush()
    pediatria, urgencias, uci = _add_services(
        repository, "Pediatría Ficticia", "Urgencias Ficticias", "UCI Ficticia"
    )
    area = make_service(name="Área Ficticia", is_active=False)
    repository.add(area)
    db_session.add_all(
        [
            make_service_membership(service_id=pediatria.id, role=ServiceRole.ADMIN),
            make_service_membership(service_id=urgencias.id, role=ServiceRole.WORKER),
            make_service_membership(service_id=uci.id, is_active=False),
            make_service_membership(service_id=area.id),
            make_service_membership(user_id=ANA_ID, service_id=uci.id),
        ]
    )
    db_session.flush()


@pytest.mark.usefixtures("memberships")
def test_list_active_for_user_returns_only_active_memberships_of_active_services(
    repository: ServiceRepository,
) -> None:
    assert _names(repository.list_active_for_user(LUIS_ID)) == [
        "Pediatría Ficticia",
        "Urgencias Ficticias",
    ]


@pytest.mark.usefixtures("memberships")
def test_list_active_for_user_excludes_services_of_other_users(
    repository: ServiceRepository,
) -> None:
    assert _names(repository.list_active_for_user(ANA_ID)) == ["UCI Ficticia"]


def test_list_active_for_user_without_memberships_is_empty(
    repository: ServiceRepository, db_session: Session
) -> None:
    db_session.add(make_luis())
    _add_services(repository, "Pediatría Ficticia")

    assert repository.list_active_for_user(LUIS_ID) == []
