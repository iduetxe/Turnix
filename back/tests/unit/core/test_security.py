"""core/security.py with `firebase_admin` simulated (no network, no credentials)."""

import logging
from unittest.mock import MagicMock

import pytest
from firebase_admin import auth as firebase_auth

from turnix_back.core import firebase as core_firebase
from turnix_back.core import security
from turnix_back.core.errors import UnauthorizedError
from turnix_back.core.security import FirebaseTokenVerifier, VerifiedToken, get_token_verifier

TOKEN = "eyJhbGciOiJSUzI1NiJ9.ficticio-secreto.firma"


@pytest.fixture
def firebase(monkeypatch: pytest.MonkeyPatch) -> MagicMock:
    """Fake `firebase_admin` (app registry, shared with core/firebase.py) and
    `auth.verify_id_token`."""
    fake = MagicMock()
    fake.get_app.side_effect = ValueError("no app")
    fake.initialize_app.return_value = "fake-app"
    monkeypatch.setattr(core_firebase, "firebase_admin", fake)
    monkeypatch.setattr(security.firebase_auth, "verify_id_token", fake.verify_id_token)
    return fake


def test_valid_token_returns_verified_uid(firebase: MagicMock) -> None:
    firebase.verify_id_token.return_value = {"uid": "uid-ficticio-001", "email": "x@example.com"}

    assert FirebaseTokenVerifier().verify(TOKEN) == VerifiedToken(uid="uid-ficticio-001")


def test_verification_is_local_without_revocation_check(firebase: MagicMock) -> None:
    firebase.verify_id_token.return_value = {"uid": "uid-ficticio-001"}

    FirebaseTokenVerifier().verify(TOKEN)

    firebase.verify_id_token.assert_called_once_with(TOKEN, app="fake-app")


@pytest.mark.parametrize(
    "error",
    [
        firebase_auth.ExpiredIdTokenError("Token expired", cause=None),
        firebase_auth.InvalidIdTokenError("Invalid signature"),
        ValueError(f"Wrong number of segments in token: {TOKEN}"),
        firebase_auth.CertificateFetchError("boom", cause=None),
    ],
    ids=["expired", "invalid", "malformed", "certificate-fetch"],
)
def test_verification_error_raises_unauthorized(firebase: MagicMock, error: Exception) -> None:
    firebase.verify_id_token.side_effect = error

    with pytest.raises(UnauthorizedError):
        FirebaseTokenVerifier().verify(TOKEN)


@pytest.mark.parametrize("claims", [{}, {"uid": ""}, {"uid": 42}])
def test_token_without_usable_uid_raises_unauthorized(
    firebase: MagicMock, claims: dict[str, object]
) -> None:
    firebase.verify_id_token.return_value = claims

    with pytest.raises(UnauthorizedError):
        FirebaseTokenVerifier().verify(TOKEN)


def test_token_never_appears_in_error_or_logs(
    firebase: MagicMock, caplog: pytest.LogCaptureFixture
) -> None:
    firebase.verify_id_token.side_effect = ValueError(f"Wrong number of segments in token: {TOKEN}")
    caplog.set_level(logging.DEBUG)

    with pytest.raises(UnauthorizedError) as raised:
        FirebaseTokenVerifier().verify(TOKEN)

    error = raised.value
    exposed = [str(error), repr(error), str(error.detail), caplog.text, repr(error.__cause__)]
    assert all(TOKEN not in text and "ficticio-secreto" not in text for text in exposed)
    assert error.__cause__ is None
    assert error.__suppress_context__


def test_creating_verifier_does_not_initialize_firebase(firebase: MagicMock) -> None:
    FirebaseTokenVerifier()

    firebase.initialize_app.assert_not_called()


def test_firebase_app_is_initialized_once_on_first_use(firebase: MagicMock) -> None:
    firebase.verify_id_token.return_value = {"uid": "uid-ficticio-001"}
    verifier = FirebaseTokenVerifier()

    verifier.verify(TOKEN)
    verifier.verify(TOKEN)

    firebase.initialize_app.assert_called_once_with()


def test_existing_default_firebase_app_is_reused(firebase: MagicMock) -> None:
    firebase.get_app.side_effect = None
    firebase.get_app.return_value = "existing-app"
    firebase.verify_id_token.return_value = {"uid": "uid-ficticio-001"}

    FirebaseTokenVerifier().verify(TOKEN)

    firebase.initialize_app.assert_not_called()
    firebase.verify_id_token.assert_called_once_with(TOKEN, app="existing-app")


def test_get_token_verifier_returns_shared_firebase_verifier() -> None:
    first = get_token_verifier()

    assert isinstance(first, FirebaseTokenVerifier)
    assert get_token_verifier() is first
