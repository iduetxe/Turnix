"""users/service.py with an in-memory fake repository (no database)."""

import uuid

import pytest

from tests.factories import (
    ANA_UID,
    FakeIdentityProvider,
    FakeTransaction,
    FakeUserRepository,
    make_user,
    password_link_for,
)
from turnix_back.core.errors import ConflictError, ForbiddenError, ValidationError
from turnix_back.users._models import User
from turnix_back.users.exceptions import SuperAdminIdentityConflictError, UserAccessDeniedError
from turnix_back.users.schemas import CurrentUser, SuperAdminResult
from turnix_back.users.service import UserService

EMAIL = "ana.perez@example.com"
NAME = "Ana Pérez Ficticia"


def _user(*, is_active: bool = True) -> User:
    return make_user(is_active=is_active)


def test_get_me_returns_active_user() -> None:
    service = UserService(FakeUserRepository(_user()), FakeTransaction())

    assert service.get_me("uid-ficticio-001") == CurrentUser(
        id=uuid.UUID("00000000-0000-4000-8000-000000000001"),
        name="Ana Pérez Ficticia",
        email="ana.perez@example.com",
        is_super_admin=True,
    )


def test_get_me_unknown_uid_is_forbidden() -> None:
    service = UserService(FakeUserRepository(_user()), FakeTransaction())

    with pytest.raises(UserAccessDeniedError):
        service.get_me("uid-ficticio-999")


def test_get_me_deactivated_user_is_forbidden() -> None:
    service = UserService(FakeUserRepository(_user(is_active=False)), FakeTransaction())

    with pytest.raises(UserAccessDeniedError):
        service.get_me("uid-ficticio-001")


def test_access_denied_maps_to_403() -> None:
    assert issubclass(UserAccessDeniedError, ForbiddenError)


def test_unknown_and_deactivated_get_the_same_message() -> None:
    unknown = UserService(FakeUserRepository(), FakeTransaction()).get_me
    deactivated = UserService(FakeUserRepository(_user(is_active=False)), FakeTransaction()).get_me

    messages = set()
    for call in (unknown, deactivated):
        with pytest.raises(UserAccessDeniedError) as raised:
            call("uid-ficticio-001")
        messages.add(raised.value.detail)

    assert len(messages) == 1


# --- create_superadmin (design D8) ---------------------------------------------------


class _Env:
    """Service wired to in-memory fakes."""

    def __init__(self, *users: User, accounts: dict[str, str] | None = None) -> None:
        self.repository = FakeUserRepository(*users)
        self.transaction = FakeTransaction()
        self.identity = FakeIdentityProvider(accounts)
        self.service = UserService(
            self.repository,  # type: ignore[arg-type]
            self.transaction,
            identity_provider=self.identity,
        )


def test_create_superadmin_first_time_creates_user_in_provider_and_database() -> None:
    env = _Env()

    result = env.service.create_superadmin(EMAIL, NAME)

    (user,) = env.repository.users.values()
    assert (user.email, user.name, user.is_super_admin, user.is_active) == (EMAIL, NAME, True, True)
    assert user.firebase_uid == env.identity.accounts[EMAIL]
    assert env.identity.created == [(EMAIL, NAME)]
    assert result == SuperAdminResult(
        email=EMAIL, name=NAME, created=True, is_active=True, password_link=password_link_for(EMAIL)
    )


def test_create_superadmin_normalizes_email_and_name() -> None:
    env = _Env()

    env.service.create_superadmin("  Ana.Perez@Example.COM ", "  Ana Pérez Ficticia  ")

    (user,) = env.repository.users.values()
    assert (user.email, user.name) == (EMAIL, NAME)
    assert env.identity.created == [(EMAIL, NAME)]


def test_create_superadmin_commits_before_generating_the_link() -> None:
    env = _Env()
    commits_at_link: list[int] = []
    original = env.identity.generate_password_link

    def link(email: str) -> str:
        commits_at_link.append(env.transaction.commits)
        return original(email)

    env.identity.generate_password_link = link  # type: ignore[method-assign]

    env.service.create_superadmin(EMAIL, NAME)

    assert commits_at_link == [1]


@pytest.mark.parametrize(
    ("email", "name"),
    [("ana.perez@", NAME), ("   ", NAME), (EMAIL, "   "), (EMAIL, "")],
    ids=["email-incomplete", "email-blank", "name-blank", "name-empty"],
)
def test_create_superadmin_invalid_data_has_no_effect(email: str, name: str) -> None:
    env = _Env()

    with pytest.raises(ValidationError):
        env.service.create_superadmin(email, name)

    assert env.identity.calls == []
    assert env.repository.users == {}
    assert env.transaction.commits == 0


def test_create_superadmin_invalid_email_message_is_spanish() -> None:
    with pytest.raises(ValidationError, match="email"):
        _Env().service.create_superadmin("ana.perez@", NAME)


def test_create_superadmin_repeated_with_other_spelling_is_idempotent() -> None:
    env = _Env()
    env.service.create_superadmin(EMAIL, NAME)

    result = env.service.create_superadmin("ANA.PEREZ@example.com", NAME)

    assert len(env.repository.users) == 1
    assert len(env.identity.accounts) == 1
    assert result.created is False


def test_create_superadmin_reuses_firebase_account_without_row() -> None:
    env = _Env(accounts={EMAIL: ANA_UID})

    result = env.service.create_superadmin(EMAIL, NAME)

    assert env.identity.created == []
    user = env.repository.users[ANA_UID]
    assert user.is_super_admin is True
    assert result.created is True


def test_create_superadmin_promotes_existing_user_keeping_uid_and_name() -> None:
    existing = make_user(name="Ana Original", is_super_admin=False)
    env = _Env(existing, accounts={EMAIL: ANA_UID})

    result = env.service.create_superadmin(EMAIL, "Otro Nombre")

    assert (existing.is_super_admin, existing.firebase_uid, existing.name) == (
        True,
        ANA_UID,
        "Ana Original",
    )
    assert result.name == "Ana Original"
    assert env.transaction.commits == 1


def test_create_superadmin_deactivated_user_stays_deactivated_and_is_reported() -> None:
    existing = make_user(is_active=False, is_super_admin=False)
    env = _Env(existing, accounts={EMAIL: ANA_UID})

    result = env.service.create_superadmin(EMAIL, NAME)

    assert existing.is_super_admin is True
    assert existing.is_active is False
    assert result.is_active is False


def test_create_superadmin_row_with_other_uid_fails_without_changes() -> None:
    existing = make_user(firebase_uid="uid-ficticio-otro", is_super_admin=False)
    env = _Env(existing, accounts={EMAIL: ANA_UID})

    with pytest.raises(SuperAdminIdentityConflictError):
        env.service.create_superadmin(EMAIL, NAME)

    assert existing.is_super_admin is False
    assert existing.firebase_uid == "uid-ficticio-otro"
    assert env.transaction.commits == 0
    assert "generate_password_link" not in env.identity.calls


def test_create_superadmin_uid_linked_to_other_email_fails_without_changes() -> None:
    existing = make_user(email="ana.antigua@example.com", is_super_admin=False)
    env = _Env(existing, accounts={EMAIL: ANA_UID})

    with pytest.raises(SuperAdminIdentityConflictError):
        env.service.create_superadmin(EMAIL, NAME)

    assert list(env.repository.users.values()) == [existing]
    assert existing.is_super_admin is False
    assert env.transaction.commits == 0


def test_identity_conflict_is_a_conflict_error() -> None:
    assert issubclass(SuperAdminIdentityConflictError, ConflictError)
