"""core/firebase.py with `firebase_admin` simulated (no network, no credentials)."""

from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from firebase_admin import auth as firebase_auth

from turnix_back.core import firebase
from turnix_back.core.firebase import (
    FirebaseIdentityProvider,
    LazyFirebaseApp,
    get_identity_provider,
)

EMAIL = "ana.perez@example.com"
NAME = "Ana Pérez Ficticia"
LINK = "https://example.com/__/auth/action?mode=resetPassword&oobCode=ficticio"


@pytest.fixture
def firebase_admin_fake(monkeypatch: pytest.MonkeyPatch) -> MagicMock:
    """Fake `firebase_admin` app registry (no default app yet)."""
    fake = MagicMock()
    fake.get_app.side_effect = ValueError("no app")
    fake.initialize_app.return_value = "fake-app"
    monkeypatch.setattr(firebase, "firebase_admin", fake)
    return fake


@pytest.fixture
def auth(monkeypatch: pytest.MonkeyPatch, firebase_admin_fake: MagicMock) -> MagicMock:
    """Fake `firebase_admin.auth` user-management functions (errors stay real)."""
    fake = MagicMock()
    for name in ("get_user_by_email", "create_user", "generate_password_reset_link"):
        monkeypatch.setattr(firebase.firebase_auth, name, getattr(fake, name))
    return fake


def test_existing_user_is_reused_without_creating(auth: MagicMock) -> None:
    auth.get_user_by_email.return_value = SimpleNamespace(uid="uid-ficticio-001")

    uid = FirebaseIdentityProvider().get_or_create_user(EMAIL, NAME)

    assert uid == "uid-ficticio-001"
    auth.get_user_by_email.assert_called_once_with(EMAIL, app="fake-app")
    auth.create_user.assert_not_called()


def test_missing_user_is_created_without_password(auth: MagicMock) -> None:
    auth.get_user_by_email.side_effect = firebase_auth.UserNotFoundError("not found")
    auth.create_user.return_value = SimpleNamespace(uid="uid-ficticio-002")

    uid = FirebaseIdentityProvider().get_or_create_user(EMAIL, NAME)

    assert uid == "uid-ficticio-002"
    auth.create_user.assert_called_once_with(email=EMAIL, display_name=NAME, app="fake-app")
    assert "password" not in auth.create_user.call_args.kwargs


def test_user_created_concurrently_is_looked_up_again(auth: MagicMock) -> None:
    auth.get_user_by_email.side_effect = [
        firebase_auth.UserNotFoundError("not found"),
        SimpleNamespace(uid="uid-ficticio-003"),
    ]
    auth.create_user.side_effect = firebase_auth.EmailAlreadyExistsError("exists", None, None)

    assert FirebaseIdentityProvider().get_or_create_user(EMAIL, NAME) == "uid-ficticio-003"


def test_generate_password_link_returns_the_link(auth: MagicMock) -> None:
    auth.generate_password_reset_link.return_value = LINK

    assert FirebaseIdentityProvider().generate_password_link(EMAIL) == LINK
    auth.generate_password_reset_link.assert_called_once_with(EMAIL, app="fake-app")


def test_creating_provider_does_not_initialize_firebase(firebase_admin_fake: MagicMock) -> None:
    FirebaseIdentityProvider()

    firebase_admin_fake.initialize_app.assert_not_called()


def test_lazy_app_initializes_default_app_once(firebase_admin_fake: MagicMock) -> None:
    app = LazyFirebaseApp()

    assert app() == "fake-app"
    assert app() == "fake-app"
    firebase_admin_fake.initialize_app.assert_called_once_with()


def test_lazy_app_reuses_existing_default_app(firebase_admin_fake: MagicMock) -> None:
    firebase_admin_fake.get_app.side_effect = None
    firebase_admin_fake.get_app.return_value = "existing-app"

    assert LazyFirebaseApp()() == "existing-app"
    firebase_admin_fake.initialize_app.assert_not_called()


def test_get_identity_provider_returns_shared_firebase_provider() -> None:
    first = get_identity_provider()

    assert isinstance(first, FirebaseIdentityProvider)
    assert get_identity_provider() is first
