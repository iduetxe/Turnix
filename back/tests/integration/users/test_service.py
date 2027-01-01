"""users/service.create_superadmin against the local `db-test` PostgreSQL and a fake
`IdentityProvider` (no Firebase)."""

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from tests.factories import ANA_UID, FakeIdentityProvider
from turnix_back.users._models import User
from turnix_back.users._repository import UserRepository
from turnix_back.users.exceptions import SuperAdminIdentityConflictError
from turnix_back.users.service import UserService

pytestmark = pytest.mark.integration

EMAIL = "ana.perez@example.com"
NAME = "Ana Pérez Ficticia"


def _service(session: Session, identity: FakeIdentityProvider) -> UserService:
    return UserService(UserRepository(session), session, identity_provider=identity)


def _users(session: Session) -> list[User]:
    session.expire_all()
    return list(session.scalars(select(User)))


def test_create_superadmin_persists_new_user(db_session: Session) -> None:
    identity = FakeIdentityProvider()

    _service(db_session, identity).create_superadmin(EMAIL, NAME)

    (user,) = _users(db_session)
    assert (user.email, user.name, user.is_super_admin, user.is_active) == (EMAIL, NAME, True, True)
    assert user.firebase_uid == identity.accounts[EMAIL]


def test_create_superadmin_promotes_existing_user(db_session: Session) -> None:
    db_session.add(User(firebase_uid=ANA_UID, email=EMAIL, name="Ana Original", is_active=False))
    db_session.flush()

    _service(db_session, FakeIdentityProvider({EMAIL: ANA_UID})).create_superadmin(
        "ANA.PEREZ@example.com", NAME
    )

    (user,) = _users(db_session)
    assert (user.firebase_uid, user.name, user.is_super_admin, user.is_active) == (
        ANA_UID,
        "Ana Original",
        True,
        False,
    )


def test_create_superadmin_with_other_uid_changes_nothing(db_session: Session) -> None:
    db_session.add(User(firebase_uid="uid-ficticio-otro", email=EMAIL, name=NAME))
    db_session.flush()

    with pytest.raises(SuperAdminIdentityConflictError):
        _service(db_session, FakeIdentityProvider({EMAIL: ANA_UID})).create_superadmin(EMAIL, NAME)

    db_session.expire_all()
    assert db_session.scalar(select(func.count()).select_from(User)) == 1
    (user,) = _users(db_session)
    assert (user.firebase_uid, user.is_super_admin) == ("uid-ficticio-otro", False)
