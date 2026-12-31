"""`create-superadmin` end to end: root CLI → users/cli → service → `db-test` PostgreSQL,
with a fake `IdentityProvider` (no Firebase)."""

from collections.abc import Iterator
from contextlib import contextmanager

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from tests.factories import FakeIdentityProvider, password_link_for
from turnix_back import cli
from turnix_back.users import cli as users_cli
from turnix_back.users._models import User

pytestmark = pytest.mark.integration

EMAIL = "ana.perez@example.com"
NAME = "Ana Pérez Ficticia"


@pytest.fixture
def identity(monkeypatch: pytest.MonkeyPatch, db_session: Session) -> FakeIdentityProvider:
    """Fake provider, and the CLI's `session_scope` bound to the rolled-back test session."""
    fake = FakeIdentityProvider()

    @contextmanager
    def session_scope() -> Iterator[Session]:
        yield db_session

    monkeypatch.setattr(users_cli, "session_scope", session_scope)
    monkeypatch.setattr(users_cli, "get_identity_provider", lambda: fake)
    return fake


def _users(session: Session) -> list[User]:
    session.expire_all()
    return list(session.scalars(select(User)))


def test_first_superadmin(
    identity: FakeIdentityProvider, db_session: Session, capsys: pytest.CaptureFixture[str]
) -> None:
    code = cli.main(["create-superadmin", "--email", EMAIL, "--name", NAME])

    assert code == 0
    (user,) = _users(db_session)
    assert (user.email, user.name, user.is_super_admin, user.is_active) == (EMAIL, NAME, True, True)
    assert user.firebase_uid == identity.accounts[EMAIL]
    assert password_link_for(EMAIL) in capsys.readouterr().out


def test_repeated_command_is_idempotent(
    identity: FakeIdentityProvider, db_session: Session
) -> None:
    args = ["create-superadmin", "--email", EMAIL, "--name", NAME]
    cli.main(args)
    first_uid = _users(db_session)[0].firebase_uid

    code = cli.main(["create-superadmin", "--email", "ANA.PEREZ@example.com", "--name", NAME])

    assert code == 0
    (user,) = _users(db_session)
    assert (user.firebase_uid, user.is_super_admin) == (first_uid, True)
    assert len(identity.accounts) == 1


def test_data_with_uppercase_and_spaces_is_normalized(
    identity: FakeIdentityProvider, db_session: Session
) -> None:
    code = cli.main(
        ["create-superadmin", "--email", "  Ana.Perez@Example.COM ", "--name", f"  {NAME}  "]
    )

    assert code == 0
    (user,) = _users(db_session)
    assert (user.email, user.name) == (EMAIL, NAME)
    assert list(identity.accounts) == [EMAIL]


def test_invalid_email_creates_nothing(identity: FakeIdentityProvider, db_session: Session) -> None:
    code = cli.main(["create-superadmin", "--email", "ana.perez@", "--name", NAME])

    assert code != 0
    assert _users(db_session) == []
    assert identity.calls == []
