"""Input/output models of the `services` module (aligned with docs/contracts/openapi.yaml).

`ServiceRole` lives here, the lowest layer of the module, so that `_models` can use it
and other modules can import it without touching `_models` (design D2).
"""

import uuid
from datetime import UTC, datetime
from enum import StrEnum
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict

from turnix_back.core.types import ServiceName


class ServiceRole(StrEnum):
    """Role of a membership (glossary «Rol en el Servicio»).

    `worker` is an access role of a User, not the `Worker` entity (staff member).
    """

    ADMIN = "admin"
    WORKER = "worker"


def _to_utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


# Serialized in ISO 8601 with the `Z` suffix (design D1).
UtcDatetime = Annotated[datetime, AfterValidator(_to_utc)]


class ServiceResponse(BaseModel):
    """A Service as returned by the API: exactly `id`, `name` and `created_at`."""

    model_config = ConfigDict(frozen=True, from_attributes=True)

    id: uuid.UUID
    name: str
    created_at: UtcDatetime


class ServiceListResponse(BaseModel):
    """`GET /api/v1/services`: the Services the user can access, without pagination.

    Wrapped in an object so fields (e.g. pagination) can be added without breaking
    the contract (design D1).
    """

    items: list[ServiceResponse]


class ServiceCreate(BaseModel):
    """`POST /api/v1/services`: name of the new Service (design D3)."""

    name: ServiceName
