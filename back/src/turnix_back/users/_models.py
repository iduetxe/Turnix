"""SQLAlchemy model of the `users` table (design D6). Private to the `users` module.

The database is the source of truth for the user (email, name, permissions): the
back never authorizes from token claims. Deactivation (`is_active`) is global.
"""

from sqlalchemy import Text, text
from sqlalchemy.orm import Mapped, mapped_column

from turnix_back.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin
from turnix_back.core.types import EmailType, PersonNameType


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Person with an account to sign in to Turnix (Firebase Auth identity)."""

    __tablename__ = "users"

    firebase_uid: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    email: Mapped[str] = mapped_column(EmailType, nullable=False, unique=True)
    name: Mapped[str] = mapped_column(PersonNameType, nullable=False)
    is_super_admin: Mapped[bool] = mapped_column(
        nullable=False, default=False, server_default=text("false")
    )
    is_active: Mapped[bool] = mapped_column(
        nullable=False, default=True, server_default=text("true")
    )
