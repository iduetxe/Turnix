"""HTTP endpoints of the `users` module (mounted by `main.py` under `/api/v1`)."""

from fastapi import APIRouter

from turnix_back.core.errors import ForbiddenError, UnauthorizedError, problem_responses
from turnix_back.users.dependencies import CurrentUserDep
from turnix_back.users.schemas import MeResponse

router = APIRouter(tags=["users"])


@router.get(
    "/me",
    operation_id="getMe",
    summary="Datos del usuario autenticado",
    description=(
        "Devuelve el nombre, el email y si es superadministrador del usuario autenticado, "
        "tal como están guardados en la base de datos del back."
    ),
    responses=problem_responses(UnauthorizedError, ForbiddenError),
)
def get_me(user: CurrentUserDep) -> MeResponse:
    # Any authenticated, active user: the role is not checked, it is part of the answer.
    return MeResponse(name=user.name, email=user.email, is_super_admin=user.is_super_admin)
