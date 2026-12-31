"""Firebase Auth account management (design D8): `IdentityProvider` and its Admin SDK
implementation, plus the lazy Firebase app shared with `core/security.py`.

Accounts are created WITHOUT a password: the user sets it through the link returned
by `generate_password_link`. Passwords never go through the back.

The default Firebase app is initialized on first use (Application Default
Credentials in Cloud Run), so the app, the CLI and tests start without credentials.
"""

import threading
from functools import lru_cache
from typing import Any, Protocol

import firebase_admin
from firebase_admin import auth as firebase_auth

# Serializes get-or-initialize of the default app across every `LazyFirebaseApp`.
_init_lock = threading.Lock()


def _default_app() -> Any:  # `Any`: firebase_admin is untyped (mypy override)
    with _init_lock:
        try:
            return firebase_admin.get_app()
        except ValueError:
            return firebase_admin.initialize_app()


class LazyFirebaseApp:
    """Default Firebase app, resolved (and initialized if needed) on first call."""

    def __init__(self) -> None:
        self._app: Any = None
        self._lock = threading.Lock()

    def __call__(self) -> Any:
        with self._lock:
            if self._app is None:
                self._app = _default_app()
            return self._app


class IdentityProvider(Protocol):
    """Account management in the identity provider (Firebase Auth)."""

    def get_or_create_user(self, email: str, name: str) -> str:
        """Uid of the account with `email`; creates it (without password) if missing."""
        ...

    def generate_password_link(self, email: str) -> str:
        """Link for the account owner to set their password."""
        ...


class FirebaseIdentityProvider:
    """`IdentityProvider` backed by the Firebase Admin SDK."""

    def __init__(self) -> None:
        self._app = LazyFirebaseApp()

    def get_or_create_user(self, email: str, name: str) -> str:
        app = self._app()
        try:
            record = firebase_auth.get_user_by_email(email, app=app)
        except firebase_auth.UserNotFoundError:
            try:
                record = firebase_auth.create_user(email=email, display_name=name, app=app)
            except firebase_auth.EmailAlreadyExistsError:
                # Created concurrently between the lookup and the creation.
                record = firebase_auth.get_user_by_email(email, app=app)
        uid: str = record.uid
        return uid

    def generate_password_link(self, email: str) -> str:
        link: str = firebase_auth.generate_password_reset_link(email, app=self._app())
        return link


@lru_cache(maxsize=1)
def get_identity_provider() -> IdentityProvider:
    """Process-wide provider (replaced with a fake in tests)."""
    return FirebaseIdentityProvider()
