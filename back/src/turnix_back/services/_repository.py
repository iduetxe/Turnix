"""Queries on `services` (private to the module). No commits and no business rules.

`services` is a platform module (no tenant), so methods take no `service_id`. The
isolation of the listing comes from the `user_id` filter of `list_active_for_user`
(design D6), the only query that crosses users and Services.
"""

import uuid

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from turnix_back.services._models import Service, ServiceMembership


def _active_services() -> Select[Service]:
    """Active Services by name ignoring case, then creation, then id (design D4).

    Accented letters sort with their base letter through the database collation.
    """
    return (
        select(Service)
        .where(Service.is_active.is_(True))
        .order_by(func.lower(Service.name), Service.created_at, Service.id)
    )


class ServiceRepository:
    """Data access for `Service` (and the memberships that give access to it)."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, service: Service) -> None:
        """Stage the Service and flush, so defaults and constraint violations surface here."""
        self._session.add(service)
        self._session.flush()

    def list_active(self) -> list[Service]:
        return list(self._session.scalars(_active_services()).all())

    def list_active_for_user(self, user_id: uuid.UUID) -> list[Service]:
        """Active Services where the user has an active membership, whatever the role."""
        statement = (
            _active_services()
            .join(ServiceMembership, ServiceMembership.service_id == Service.id)
            .where(
                ServiceMembership.user_id == user_id,
                ServiceMembership.is_active.is_(True),
            )
        )
        return list(self._session.scalars(statement).all())
