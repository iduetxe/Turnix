"""Fictitious test data and in-memory fakes shared by unit and integration tests."""

import uuid
from collections.abc import Iterable
from datetime import UTC, datetime

from turnix_back.core.errors import UnauthorizedError
from turnix_back.core.security import VerifiedToken
from turnix_back.services._models import Service, ServiceMembership
from turnix_back.services.schemas import ServiceRole
from turnix_back.users._models import User

ANA_ID = uuid.UUID("00000000-0000-4000-8000-000000000001")
ANA_UID = "uid-ficticio-001"
ANA_TOKEN = "token-ficticio-ana"
LUIS_ID = uuid.UUID("00000000-0000-4000-8000-000000000002")
LUIS_UID = "uid-ficticio-002"
LUIS_TOKEN = "token-ficticio-luis"
LUIS_EMAIL = "luis.gomez@example.com"
LUIS_NAME = "Luis Gómez Ficticio"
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


def make_luis(*, is_active: bool = True) -> User:
    """`Luis Gómez Ficticio`: active user without `is_super_admin`."""
    return make_user(
        id=LUIS_ID,
        firebase_uid=LUIS_UID,
        email=LUIS_EMAIL,
        name=LUIS_NAME,
        is_active=is_active,
        is_super_admin=False,
    )


PEDIATRIA_ID = uuid.UUID("00000000-0000-4000-8000-0000000000a1")
URGENCIAS_ID = uuid.UUID("00000000-0000-4000-8000-0000000000a2")
UCI_ID = uuid.UUID("00000000-0000-4000-8000-0000000000a3")
# `created_at` of the contract examples (docs/contracts/examples/service-*.json).
JAN_1_09H = datetime(2027, 1, 1, 9, 0, tzinfo=UTC)
JAN_1_10H = datetime(2027, 1, 1, 10, 0, tzinfo=UTC)


def make_service(
    *,
    name: str = "Pediatría Ficticia",
    id: uuid.UUID | None = None,
    is_active: bool = True,
    created_at: datetime | None = None,
) -> Service:
    """A Service; `id`/`created_at` left unset get their defaults when persisted."""
    service = Service(name=name, is_active=is_active)
    if id is not None:
        service.id = id
    if created_at is not None:
        service.created_at = created_at
        service.updated_at = created_at
    return service


def make_service_membership(
    *,
    user_id: uuid.UUID = LUIS_ID,
    service_id: uuid.UUID = PEDIATRIA_ID,
    role: str = ServiceRole.ADMIN,
    is_active: bool = True,
) -> ServiceMembership:
    return ServiceMembership(user_id=user_id, service_id=service_id, role=role, is_active=is_active)


class FakeTokenVerifier:
    """`TokenVerifier` that accepts only the tokens it knows (token -> uid)."""

    def __init__(self, tokens: dict[str, str] | None = None) -> None:
        self.tokens = (
            tokens
            if tokens is not None
            else {ANA_TOKEN: ANA_UID, LUIS_TOKEN: LUIS_UID, UNKNOWN_TOKEN: UNKNOWN_UID}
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


class FakeServiceRepository:
    """In-memory `ServiceRepository`. Records which query was used.

    `add` simulates the `flush`: the mixins' `id`/`created_at` defaults are only applied
    when persisting, so it assigns them if missing (design D4).
    """

    def __init__(
        self,
        *services: Service,
        memberships: tuple[ServiceMembership, ...] = (),
        next_ids: tuple[uuid.UUID, ...] = (),
    ) -> None:
        self.services = list(services)
        self.memberships = list(memberships)
        self.calls: list[str] = []
        self._clock = JAN_1_09H
        self._next_ids = list(next_ids)  # ids given by `add`, in order (then random)

    def add(self, service: Service) -> None:
        self.calls.append("add")
        if service.id is None:
            service.id = self._next_ids.pop(0) if self._next_ids else uuid.uuid4()
        if service.created_at is None:
            service.created_at = self._clock
            service.updated_at = self._clock
        if service.is_active is None:
            service.is_active = True
        self.services.append(service)

    def list_active(self) -> list[Service]:
        self.calls.append("list_active")
        return self._sorted(s for s in self.services if s.is_active)

    def list_active_for_user(self, user_id: uuid.UUID) -> list[Service]:
        self.calls.append(f"list_active_for_user:{user_id}")
        allowed = {m.service_id for m in self.memberships if m.user_id == user_id and m.is_active}
        return self._sorted(s for s in self.services if s.is_active and s.id in allowed)

    @staticmethod
    def _sorted(services: Iterable[Service]) -> list[Service]:
        return sorted(services, key=lambda s: (s.name.lower(), s.created_at, str(s.id)))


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
