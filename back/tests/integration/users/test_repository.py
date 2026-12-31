"""users/_repository.py against the local `db-test` PostgreSQL."""

import pytest
from sqlalchemy.orm import Session

from turnix_back.users._models import User
from turnix_back.users._repository import UserRepository

pytestmark = pytest.mark.integration


@pytest.fixture
def repository(db_session: Session) -> UserRepository:
    return UserRepository(db_session)


@pytest.fixture
def ana(repository: UserRepository) -> User:
    user = User(firebase_uid="uid-ficticio-001", email="ana.perez@example.com", name="Ana Pérez")
    repository.add(user)
    return user


def test_add_persists_user(repository: UserRepository, db_session: Session, ana: User) -> None:
    db_session.expire_all()

    assert db_session.get(User, ana.id) is not None


def test_get_by_firebase_uid_finds_user(repository: UserRepository, ana: User) -> None:
    assert repository.get_by_firebase_uid("uid-ficticio-001") == ana


def test_get_by_firebase_uid_returns_none_when_missing(
    repository: UserRepository, ana: User
) -> None:
    assert repository.get_by_firebase_uid("uid-ficticio-999") is None


def test_get_by_email_finds_user_with_other_spelling(repository: UserRepository, ana: User) -> None:
    assert repository.get_by_email("ANA.PEREZ@example.com ") == ana


def test_get_by_email_returns_none_when_missing(repository: UserRepository, ana: User) -> None:
    assert repository.get_by_email("nadie@example.com") is None
