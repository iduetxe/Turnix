"""users/cli.py (`create-superadmin`) through the root CLI, with fakes (no DB, no Firebase)."""

from collections.abc import Iterator
from contextlib import contextmanager

import pytest

from tests.factories import (
    ANA_TOKEN,
    ANA_UID,
    FakeIdentityProvider,
    FakeTransaction,
    FakeUserRepository,
    make_user,
    password_link_for,
)
from turnix_back import cli
from turnix_back.users import cli as users_cli

EMAIL = "ana.perez@example.com"
NAME = "Ana Pérez Ficticia"
ARGS = ["create-superadmin", "--email", EMAIL, "--name", NAME]


class _Fakes:
    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        self.repository = FakeUserRepository()
        self.identity = FakeIdentityProvider()
        self.transaction = FakeTransaction()

        @contextmanager
        def session_scope() -> Iterator[FakeTransaction]:
            yield self.transaction

        monkeypatch.setattr(users_cli, "session_scope", session_scope)
        monkeypatch.setattr(users_cli, "UserRepository", lambda _session: self.repository)
        monkeypatch.setattr(users_cli, "get_identity_provider", lambda: self.identity)

    def nothing_created(self) -> bool:
        return not self.repository.users and not self.identity.accounts


@pytest.fixture
def fakes(monkeypatch: pytest.MonkeyPatch) -> _Fakes:
    return _Fakes(monkeypatch)


def test_create_superadmin_succeeds_with_exit_code_zero(fakes: _Fakes) -> None:
    assert cli.main(ARGS) == 0

    (user,) = fakes.repository.users.values()
    assert (user.email, user.is_super_admin) == (EMAIL, True)


@pytest.mark.parametrize("missing", ["--email", "--name"])
def test_email_and_name_are_required(fakes: _Fakes, missing: str) -> None:
    args = list(ARGS)
    index = args.index(missing)
    del args[index : index + 2]

    with pytest.raises(SystemExit) as raised:
        cli.main(args)

    assert raised.value.code != 0
    assert fakes.nothing_created()


def test_password_option_does_not_exist(fakes: _Fakes, capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as raised:
        cli.main([*ARGS, "--password", "secreto"])

    assert raised.value.code != 0
    assert fakes.nothing_created()
    assert "secreto" not in capsys.readouterr().out


def test_output_has_the_link_and_no_password_or_token(
    fakes: _Fakes, capsys: pytest.CaptureFixture[str]
) -> None:
    cli.main(ARGS)

    out = capsys.readouterr()
    assert password_link_for(EMAIL) in out.out
    for secret in ("secreto", ANA_TOKEN, "password=", "token"):
        assert secret not in out.out + out.err


def test_deactivated_user_is_reported(fakes: _Fakes, capsys: pytest.CaptureFixture[str]) -> None:
    fakes.repository.add(make_user(is_active=False, is_super_admin=False))
    fakes.identity.accounts[EMAIL] = ANA_UID

    assert cli.main(ARGS) == 0

    assert "desactivado" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("args", "message"),
    [
        (["create-superadmin", "--email", "ana.perez@", "--name", NAME], "email"),
        (["create-superadmin", "--email", EMAIL, "--name", "   "], "nombre"),
    ],
    ids=["invalid-email", "empty-name"],
)
def test_invalid_data_exits_non_zero_with_spanish_message(
    fakes: _Fakes, capsys: pytest.CaptureFixture[str], args: list[str], message: str
) -> None:
    assert cli.main(args) != 0

    err = capsys.readouterr().err
    assert message in err
    assert "no" in err  # «no tiene un formato válido» / «no puede estar vacío»
    assert fakes.nothing_created()
    assert fakes.transaction.commits == 0


def test_identity_conflict_exits_non_zero(
    fakes: _Fakes, capsys: pytest.CaptureFixture[str]
) -> None:
    fakes.repository.add(make_user(firebase_uid="uid-ficticio-otro"))
    fakes.identity.accounts[EMAIL] = ANA_UID

    assert cli.main(ARGS) != 0

    assert "otra cuenta de Firebase" in capsys.readouterr().err
