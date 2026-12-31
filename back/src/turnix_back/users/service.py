"""Use cases of the `users` module. The service owns the transaction."""

import logging
from typing import Protocol

from turnix_back.core.firebase import IdentityProvider
from turnix_back.core.normalization import normalize_email, normalize_name
from turnix_back.users._models import User
from turnix_back.users._repository import UserRepository
from turnix_back.users.exceptions import (
    ACCOUNT_LINKED_TO_OTHER_EMAIL_DETAIL,
    EMAIL_LINKED_TO_OTHER_ACCOUNT_DETAIL,
    SuperAdminIdentityConflictError,
    UserAccessDeniedError,
)
from turnix_back.users.schemas import CurrentUser, SuperAdminResult

logger = logging.getLogger(__name__)


class Transaction(Protocol):
    """What the service needs from the session to own the transaction."""

    def commit(self) -> None: ...

    def rollback(self) -> None: ...


class UserService:
    """Users use cases over a `UserRepository`.

    `identity_provider` is only needed by `create_superadmin` (CLI composition).
    """

    def __init__(
        self,
        repository: UserRepository,
        transaction: Transaction,
        *,
        identity_provider: IdentityProvider | None = None,
    ) -> None:
        self._repository = repository
        self._transaction = transaction
        self._identity_provider = identity_provider

    def get_me(self, firebase_uid: str) -> CurrentUser:
        """Active user of a verified uid; unknown or deactivated → `UserAccessDeniedError`."""
        user = self._repository.get_by_firebase_uid(firebase_uid)
        if user is None or not user.is_active:
            raise UserAccessDeniedError
        return CurrentUser(
            id=user.id, name=user.name, email=user.email, is_super_admin=user.is_super_admin
        )

    def create_superadmin(self, email: str, name: str) -> SuperAdminResult:
        """Create (or promote) a `SuperAdmin`, idempotently (design D8).

        1. Normalize and validate before any effect (`ValidationError`).
        2. Firebase account by email, created without password if missing.
        3. Upsert by email: new row with the Firebase uid and `is_super_admin`, or set
           `is_super_admin` on the existing row without touching uid, name or
           `is_active`. A row whose uid differs from the Firebase account (or the
           account's uid linked to another email) → `SuperAdminIdentityConflictError`,
           with no database change. Then commit.
        4. Password link.
        """
        if self._identity_provider is None:
            raise RuntimeError("create_superadmin requires an identity provider")
        email = normalize_email(email)
        name = normalize_name(name)

        uid = self._identity_provider.get_or_create_user(email, name)

        user = self._repository.get_by_email(email)
        created = user is None
        if user is None:
            if self._repository.get_by_firebase_uid(uid) is not None:
                raise SuperAdminIdentityConflictError(ACCOUNT_LINKED_TO_OTHER_EMAIL_DETAIL)
            user = User(
                firebase_uid=uid, email=email, name=name, is_super_admin=True, is_active=True
            )
            self._repository.add(user)
        elif user.firebase_uid != uid:
            raise SuperAdminIdentityConflictError(EMAIL_LINKED_TO_OTHER_ACCOUNT_DETAIL)
        else:
            user.is_super_admin = True
        result_name, is_active = user.name, user.is_active
        self._transaction.commit()

        if not is_active:
            logger.warning("Super admin granted to a deactivated user")
        link = self._identity_provider.generate_password_link(email)
        return SuperAdminResult(
            email=email,
            name=result_name,
            created=created,
            is_active=is_active,
            password_link=link,
        )
