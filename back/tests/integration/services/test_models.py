"""services and service_memberships against the local `db-test` PostgreSQL (design D2).

Scenarios of the requirement «Pertenencia de un usuario a un Servicio».
"""

import uuid

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from tests.factories import (
    LUIS_ID,
    PEDIATRIA_ID,
    URGENCIAS_ID,
    make_luis,
    make_service,
    make_service_membership,
)
from turnix_back.services._models import Service, ServiceMembership
from turnix_back.services.schemas import ServiceRole

pytestmark = pytest.mark.integration

MISSING_USER_ID = uuid.UUID("00000000-0000-4000-8000-0000000000ff")
# pg8000 raises unique violations as IntegrityError but FK/CHECK violations as
# ProgrammingError: check the SQLSTATE instead (class 23, integrity constraint violation).
UNIQUE_VIOLATION = "23505"
FOREIGN_KEY_VIOLATION = "23503"
CHECK_VIOLATION = "23514"


def _rejected_with(session: Session) -> str:
    with pytest.raises(DBAPIError) as raised:
        session.flush()
    sqlstate: str = raised.value.orig.args[0]["C"]  # type: ignore[union-attr]
    return sqlstate


@pytest.fixture
def luis_and_services(db_session: Session) -> None:
    db_session.add(make_luis())
    db_session.add(make_service(id=PEDIATRIA_ID, name="Pediatría Ficticia"))
    db_session.add(make_service(id=URGENCIAS_ID, name="Urgencias Ficticias"))
    db_session.flush()


@pytest.mark.usefixtures("luis_and_services")
def test_user_can_belong_to_two_services_with_different_roles(db_session: Session) -> None:
    db_session.add(make_service_membership(service_id=PEDIATRIA_ID, role=ServiceRole.ADMIN))
    db_session.add(make_service_membership(service_id=URGENCIAS_ID, role=ServiceRole.WORKER))
    db_session.flush()
    db_session.expire_all()

    rows = db_session.execute(
        select(ServiceMembership.service_id, ServiceMembership.role, ServiceMembership.is_active)
        .where(ServiceMembership.user_id == LUIS_ID)
        .order_by(ServiceMembership.role)
    ).all()

    assert [tuple(row) for row in rows] == [
        (PEDIATRIA_ID, "admin", True),
        (URGENCIAS_ID, "worker", True),
    ]


@pytest.mark.usefixtures("luis_and_services")
def test_duplicate_membership_is_rejected(db_session: Session) -> None:
    db_session.add(make_service_membership(role=ServiceRole.WORKER))
    db_session.flush()
    db_session.expunge_all()
    db_session.add(make_service_membership(role=ServiceRole.ADMIN))

    assert _rejected_with(db_session) == UNIQUE_VIOLATION


@pytest.mark.usefixtures("luis_and_services")
def test_unknown_role_is_rejected(db_session: Session) -> None:
    db_session.add(make_service_membership(role="owner"))

    assert _rejected_with(db_session) == CHECK_VIOLATION


@pytest.mark.usefixtures("luis_and_services")
def test_membership_to_missing_service_is_rejected(db_session: Session) -> None:
    db_session.add(make_service_membership(service_id=uuid.uuid4()))

    assert _rejected_with(db_session) == FOREIGN_KEY_VIOLATION


@pytest.mark.usefixtures("luis_and_services")
def test_membership_of_missing_user_is_rejected(db_session: Session) -> None:
    db_session.add(make_service_membership(user_id=MISSING_USER_ID))

    assert _rejected_with(db_session) == FOREIGN_KEY_VIOLATION


def test_two_services_can_share_a_name(db_session: Session) -> None:
    first, second = make_service(), make_service()
    db_session.add_all([first, second])
    db_session.flush()

    names = db_session.scalars(select(Service.name)).all()

    assert (names, first.id != second.id) == (["Pediatría Ficticia"] * 2, True)


def test_service_name_is_stored_trimmed(db_session: Session) -> None:
    db_session.add(make_service(name="  Urgencias Ficticias  "))
    db_session.flush()

    stored = db_session.execute(text("SELECT name FROM services")).scalar_one()

    assert stored == "Urgencias Ficticias"


def test_service_defaults_apply_on_insert(db_session: Session) -> None:
    service = make_service()
    db_session.add(service)
    db_session.flush()
    db_session.expire_all()

    row = db_session.execute(text("SELECT is_active, created_at FROM services")).one()

    assert (row.is_active, row.created_at.utcoffset() is not None) == (True, True)


@pytest.mark.usefixtures("luis_and_services")
def test_membership_server_default_is_active(db_session: Session) -> None:
    db_session.execute(
        text(
            "INSERT INTO service_memberships (user_id, service_id, role, created_at) "
            "VALUES (:user_id, :service_id, 'worker', now())"
        ),
        {"user_id": LUIS_ID, "service_id": PEDIATRIA_ID},
    )

    assert db_session.execute(text("SELECT is_active FROM service_memberships")).scalar_one()
