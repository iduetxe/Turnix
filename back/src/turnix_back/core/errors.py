"""Base application errors and their central mapping to `application/problem+json`.

Module errors (`<module>/exceptions.py`) inherit from these classes; routers never
map errors themselves. Titles are user-facing, so they are in Spanish.
"""

from typing import Any, ClassVar

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

PROBLEM_JSON_MEDIA_TYPE = "application/problem+json"


class AppError(Exception):
    """Base of every expected application error (mapped to an HTTP problem)."""

    status_code: ClassVar[int] = 500
    title: ClassVar[str] = "Error interno"

    def __init__(self, detail: str | None = None) -> None:
        super().__init__(detail or self.title)
        self.detail = detail


class UnauthorizedError(AppError):
    """Missing, invalid, expired or malformed credentials (401)."""

    status_code = 401
    title = "No autenticado"


class ForbiddenError(AppError):
    """Authenticated but not allowed (403)."""

    status_code = 403
    title = "Acceso denegado"


class NotFoundError(AppError):
    """Resource does not exist or is not visible to the caller (404)."""

    status_code = 404
    title = "Recurso no encontrado"


class ConflictError(AppError):
    """The operation conflicts with the current state (409)."""

    status_code = 409
    title = "Conflicto con el estado actual"


class ValidationError(AppError, ValueError):
    """Invalid input data (422).

    Also a `ValueError`, so Pydantic validators that raise it produce a regular
    Pydantic validation error.
    """

    status_code = 422
    title = "Datos no válidos"


class ProblemDetails(BaseModel):
    """Body of every error response (RFC 9457), as documented in the OpenAPI contract."""

    type: str = "about:blank"
    title: str
    status: int
    detail: str | None = None


_PROBLEM_SCHEMA = ProblemDetails.model_json_schema()


def problem_responses(*errors: type[AppError]) -> dict[int | str, dict[str, Any]]:
    """OpenAPI `responses` entries for the given errors, as `application/problem+json`.

    `Any` mirrors FastAPI's `responses: dict[int | str, dict[str, Any]]` signature.
    """
    return {
        error.status_code: {
            "description": error.title,
            "content": {PROBLEM_JSON_MEDIA_TYPE: {"schema": _PROBLEM_SCHEMA}},
        }
        for error in errors
    }


def problem_response(error: AppError) -> JSONResponse:
    """RFC 9457 problem details response for an application error."""
    body: dict[str, object] = {
        "type": "about:blank",
        "title": error.title,
        "status": error.status_code,
    }
    if error.detail:
        body["detail"] = error.detail
    headers = {"WWW-Authenticate": "Bearer"} if isinstance(error, UnauthorizedError) else None
    return JSONResponse(
        body,
        status_code=error.status_code,
        headers=headers,
        media_type=PROBLEM_JSON_MEDIA_TYPE,
    )


async def _app_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AppError)
    return problem_response(exc)


def register_error_handlers(app: FastAPI) -> None:
    """Map every `AppError` (and subclasses) to its problem+json response."""
    app.add_exception_handler(AppError, _app_error_handler)
