"""ID token verification (design D7): `TokenVerifier` and its firebase-admin implementation.

Firebase only identifies the caller (uid); permissions come from the back's own
database. Verification is local (Google public keys, cached) and does not use
`check_revoked`, which would call Firebase on every request: immediate revocation
is `users.is_active` in the database.

The token is a credential: it never goes to logs or error messages. Messages from
the verification libraries may embed it, so they are discarded.
"""

import logging
from dataclasses import dataclass
from functools import lru_cache
from typing import Protocol

from firebase_admin import auth as firebase_auth

from turnix_back.core.errors import UnauthorizedError
from turnix_back.core.firebase import LazyFirebaseApp

logger = logging.getLogger(__name__)

INVALID_TOKEN_DETAIL = "El token de autenticación no es válido o ha caducado."


@dataclass(frozen=True)
class VerifiedToken:
    """Identity proven by a valid ID token."""

    uid: str


class TokenVerifier(Protocol):
    """Verifies an ID token; raises `UnauthorizedError` if it is not valid."""

    def verify(self, token: str) -> VerifiedToken: ...


class FirebaseTokenVerifier:
    """`TokenVerifier` backed by `firebase_admin.auth.verify_id_token`.

    The default Firebase app is initialized on first use (shared with
    `core/firebase.py`), so the app and tests start without credentials.
    """

    def __init__(self) -> None:
        self._firebase_app = LazyFirebaseApp()

    def verify(self, token: str) -> VerifiedToken:
        app = self._firebase_app()
        try:
            claims = firebase_auth.verify_id_token(token, app=app)
        except Exception as exc:  # any verification failure is a 401
            # Only the error class: library messages may contain the token.
            logger.info("ID token rejected", extra={"reason": type(exc).__name__})
            raise UnauthorizedError(INVALID_TOKEN_DETAIL) from None
        uid = claims.get("uid")
        if not isinstance(uid, str) or not uid:
            logger.info("ID token rejected", extra={"reason": "missing uid"})
            raise UnauthorizedError(INVALID_TOKEN_DETAIL)
        return VerifiedToken(uid=uid)


@lru_cache(maxsize=1)
def get_token_verifier() -> TokenVerifier:
    """FastAPI dependency: process-wide verifier (overridden with a fake in tests)."""
    return FirebaseTokenVerifier()
