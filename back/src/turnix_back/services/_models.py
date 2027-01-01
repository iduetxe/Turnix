"""SQLAlchemy models of `services` and `service_memberships` (design D2).

Private to the `services` module. These are not tenant data tables: they are the
catalogue of tenants and who can access each one. `ServiceMembership` references
`users.id` by foreign key, without importing the `User` model (rules between modules).
"""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from turnix_back.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin, utc_now
from turnix_back.core.types import ServiceNameType
from turnix_back.services.schemas import ServiceRole

_ROLE_VALUES = ", ".join(f"'{role.value}'" for role in ServiceRole)


class Service(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Tenant: a service with specialised profiles whose rosters Turnix manages.

    Names may repeat (Services are told apart by `id`).
    """

    __tablename__ = "services"

    name: Mapped[str] = mapped_column(ServiceNameType, nullable=False)
    is_active: Mapped[bool] = mapped_column(
        nullable=False, default=True, server_default=text("true")
    )


class ServiceMembership(Base):
    """Link between a User and a Service with a role; at most one per user and Service."""

    __tablename__ = "service_memberships"
    __table_args__ = (
        CheckConstraint(f"role IN ({_ROLE_VALUES})", name="ck_service_memberships_role"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    service_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("services.id"), primary_key=True, index=True
    )
    # Stored as `text` with a CHECK (not a native ENUM): values of `ServiceRole`.
    role: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(
        nullable=False, default=True, server_default=text("true")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
