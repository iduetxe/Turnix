"""Queries on `users` (private to the module). No commits and no business rules.

`users` is a platform module (no tenant), so methods take no `service_id`.
Email parameters are normalized by `EmailType` when bound.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from turnix_back.users._models import User


class UserRepository:
    """Data access for `User`."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_firebase_uid(self, firebase_uid: str) -> User | None:
        return self._session.scalar(select(User).where(User.firebase_uid == firebase_uid))

    def get_by_email(self, email: str) -> User | None:
        return self._session.scalar(select(User).where(User.email == email))

    def add(self, user: User) -> None:
        """Stage the user and flush, so constraint violations surface here."""
        self._session.add(user)
        self._session.flush()
