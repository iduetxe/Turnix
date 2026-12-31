"""users/_repository.py without a database: a mocked `Session` captures what it receives.

The queries themselves are covered against PostgreSQL in
tests/integration/users/test_repository.py; here only what needs no I/O: the
repository never commits, and search parameters are normalized before reaching SQL.
"""

from unittest.mock import MagicMock

from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session
from sqlalchemy.sql import Executable

from turnix_back.users._models import User
from turnix_back.users._repository import UserRepository


def _sql(statement: Executable) -> str:
    return str(
        statement.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True})  # type: ignore[attr-defined]
    )


def test_add_adds_and_flushes_without_commit() -> None:
    session = MagicMock(spec=Session)
    user = User(firebase_uid="uid-ficticio-001", email="ana.perez@example.com", name="Ana")

    UserRepository(session).add(user)

    session.add.assert_called_once_with(user)
    session.flush.assert_called_once_with()
    session.commit.assert_not_called()


def test_get_by_email_searches_normalized_email() -> None:
    session = MagicMock(spec=Session)

    UserRepository(session).get_by_email("ANA.PEREZ@example.com ")

    statement = session.scalar.call_args.args[0]
    assert "'ana.perez@example.com'" in _sql(statement)


def test_get_by_firebase_uid_filters_by_uid() -> None:
    session = MagicMock(spec=Session)

    UserRepository(session).get_by_firebase_uid("uid-ficticio-001")

    statement = session.scalar.call_args.args[0]
    assert "users.firebase_uid = 'uid-ficticio-001'" in _sql(statement)
