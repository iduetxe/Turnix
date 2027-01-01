"""HTTP endpoints of the `services` module (mounted by `main.py` under `/api/v1`).

The `/api/v1/services` collection has no tenant (ADR 0002, design D7).
"""

from fastapi import APIRouter, status

from turnix_back.core.errors import (
    ForbiddenError,
    UnauthorizedError,
    ValidationError,
    problem_responses,
)
from turnix_back.services.dependencies import ServiceServiceDep
from turnix_back.services.schemas import ServiceCreate, ServiceListResponse, ServiceResponse
from turnix_back.users.dependencies import CurrentUserDep, SuperAdminDep

router = APIRouter(prefix="/services", tags=["services"])


@router.get(
    "",
    operation_id="listServices",
    summary="Servicios accesibles para el usuario",
    description=(
        "Devuelve los Servicios activos a los que el usuario tiene acceso, ordenados por "
        "nombre sin distinguir mayúsculas y, a igual nombre, por fecha de creación. Un "
        "superadministrador ve todos los Servicios activos; cualquier otro usuario, solo "
        "aquellos en los que tiene una pertenencia activa."
    ),
    responses=problem_responses(UnauthorizedError, ForbiddenError),
)
def list_services(user: CurrentUserDep, service: ServiceServiceDep) -> ServiceListResponse:
    # Any authenticated, active user: what they see depends on their role and memberships.
    return ServiceListResponse(items=service.list_services(user))


@router.post(
    "",
    operation_id="createService",
    status_code=status.HTTP_201_CREATED,
    summary="Alta de un Servicio",
    description=(
        "Crea un Servicio activo con el nombre indicado (sin espacios en los extremos; "
        "se permiten nombres repetidos). Reservado a superadministradores."
    ),
    responses=problem_responses(UnauthorizedError, ForbiddenError, ValidationError),
)
def create_service(
    payload: ServiceCreate, _super_admin: SuperAdminDep, service: ServiceServiceDep
) -> ServiceResponse:
    return service.create_service(payload.name)
