"""Fictitious test data and in-memory fakes shared by unit and integration tests."""

import uuid

from turnix_back.core.errors import UnauthorizedError
from turnix_back.core.security import VerifiedToken
from turnix_back.users._models import User

ANA_ID = uuid.UUID("00000000-0000-4000-8000-000000000001")
ANA_UID = "uid-ficticio-001"
ANA_TOKEN = "token-ficticio-ana"
UNKNOWN_UID = "uid-ficticio-999"
UNKNOWN_TOKEN = "token-ficticio-desconocido"


def make_user(
    *,
    firebase_uid: str = ANA_UID,
    email: str = "ana.perez@example.com",
    name: str = "Ana Pérez Ficticia",
    is_active: bool = True,
    is_super_admin: bool = True,
    id: uuid.UUID = ANA_ID,
) -> User:
    return User(
        id=id,
        firebase_uid=firebase_uid,
        email=email,
        name=name,
        is_active=is_active,
        is_super_admin=is_super_admin,
    )


class FakeTokenVerifier:
    """`TokenVerifier` that accepts only the tokens it knows (token -> uid)."""

    def __init__(self, tokens: dict[str, str] | None = None) -> None:
        self.tokens = (
            tokens if tokens is not None else {ANA_TOKEN: ANA_UID, UNKNOWN_TOKEN: UNKNOWN_UID}
        )

    def verify(self, token: str) -> VerifiedToken:
        uid = self.tokens.get(token)
        if uid is None:
            raise UnauthorizedError("El token de autenticación no es válido o ha caducado.")
        return VerifiedToken(uid=uid)


class FakeUserRepository:
    """In-memory `UserRepository`."""

    def __init__(self, *users: User) -> None:
        self.users = {user.firebase_uid: user for user in users}

    def get_by_firebase_uid(self, firebase_uid: str) -> User | None:
        return self.users.get(firebase_uid)

    def get_by_email(self, email: str) -> User | None:
        return next((u for u in self.users.values() if u.email == email), None)

    def add(self, user: User) -> None:
        self.users[user.firebase_uid] = user


class FakeTransaction:
    """Records commits/rollbacks instead of talking to a database."""

    def __init__(self) -> None:
        self.commits = 0
        self.rollbacks = 0

    def commit(self) -> None:
        self.commits += 1

    def rollback(self) -> None:
        self.rollbacks += 1


def password_link_for(email: str) -> str:
    return f"https://example.com/__/auth/action?mode=resetPassword&oobCode=ficticio-{email}"


class FakeIdentityProvider:
    """In-memory `IdentityProvider` (email -> uid) that records every call."""

    def __init__(self, accounts: dict[str, str] | None = None) -> None:
        self.accounts = dict(accounts or {})
        self.calls: list[str] = []
        self.created: list[tuple[str, str]] = []
        self._next = 100

    def get_or_create_user(self, email: str, name: str) -> str:
        self.calls.append("get_or_create_user")
        if email not in self.accounts:
            self._next += 1
            self.accounts[email] = f"uid-ficticio-{self._next}"
            self.created.append((email, name))
        return self.accounts[email]

    def generate_password_link(self, email: str) -> str:
        self.calls.append("generate_password_link")
        return password_link_for(email)
