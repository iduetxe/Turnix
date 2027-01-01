"""Use cases of the `services` module (design D4). The service owns the transaction.

They return schemas, never models: the router cannot touch `_models`.
"""

from typing import Protocol

from turnix_back.core.normalization import normalize_service_name
from turnix_back.services._models import Service
from turnix_back.services._repository import ServiceRepository
from turnix_back.services.schemas import ServiceResponse
from turnix_back.users.schemas import CurrentUser


class Transaction(Protocol):
    """What the service needs from the session to own the transaction."""

    def commit(self) -> None: ...

    def rollback(self) -> None: ...


class ServiceService:
    """Services use cases over a `ServiceRepository`."""

    def __init__(self, repository: ServiceRepository, transaction: Transaction) -> None:
        self._repository = repository
        self._transaction = transaction

    def create_service(self, name: str) -> ServiceResponse:
        """Create an active Service (names may repeat), commit and return its data.

        Only for `SuperAdmin`: the router enforces the role.
        """
        service = Service(name=normalize_service_name(name), is_active=True)
        self._repository.add(service)
        result = ServiceResponse.model_validate(service)
        self._transaction.commit()
        return result

    def list_services(self, user: CurrentUser) -> list[ServiceResponse]:
        """Services the user can access (design D6).

        `SuperAdmin`: every active Service. Anyone else: the active Services where they
        have an active membership, whatever the role. `user.id` always comes from the
        authenticated user, never from the request.
        """
        if user.is_super_admin:
            services = self._repository.list_active()
        else:
            services = self._repository.list_active_for_user(user.id)
        return [ServiceResponse.model_validate(service) for service in services]
