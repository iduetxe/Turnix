"""Base application errors and their central mapping to `application/problem+json`.

Module errors (`<module>/exceptions.py`) inherit from these classes; routers never
map errors themselves. Titles are user-facing, so they are in Spanish.
"""

from collections.abc import Mapping, Sequence
from typing import Any, ClassVar

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

PROBLEM_JSON_MEDIA_TYPE = "application/problem+json"

# 422 texts (design D5). Centralized here: user-facing, so in Spanish.
REQUEST_VALIDATION_DETAIL = "Revisa los datos enviados."
MISSING_FIELD_MESSAGE = "Este campo es obligatorio."
INVALID_JSON_MESSAGE = "El cuerpo no es un JSON válido."
INVALID_VALUE_MESSAGE = "El valor no es válido."
BODY_FIELD = "body"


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


class FieldError(BaseModel):
    """One rejected input datum of a 422: its dotted path and a Spanish message."""

    field: str
    message: str


class ValidationProblemDetails(ProblemDetails):
    """Body of every 422 response: `ProblemDetails` plus the (always present) `errors`."""

    errors: list[FieldError]


def _inline_schema(model: type[BaseModel]) -> dict[str, Any]:
    """JSON schema of `model` with its `$defs` inlined.

    A `$ref` to `#/$defs/...` would not resolve inside the OpenAPI document (design D5).
    """
    schema = model.model_json_schema()
    definitions: dict[str, Any] = schema.pop("$defs", {})
    prefix = "#/$defs/"

    def resolve(node: Any) -> Any:
        if isinstance(node, dict):
            ref = node.get("$ref")
            if isinstance(ref, str) and ref.startswith(prefix):
                return resolve(definitions[ref.removeprefix(prefix)])
            return {key: resolve(value) for key, value in node.items()}
        if isinstance(node, list):
            return [resolve(item) for item in node]
        return node

    resolved: dict[str, Any] = resolve(schema)
    return resolved


_PROBLEM_SCHEMA = ProblemDetails.model_json_schema()
_VALIDATION_PROBLEM_SCHEMA = _inline_schema(ValidationProblemDetails)


def problem_responses(*errors: type[AppError]) -> dict[int | str, dict[str, Any]]:
    """OpenAPI `responses` entries for the given errors, as `application/problem+json`.

    `ValidationError` (422) is declared with `ValidationProblemDetails`; declaring it
    also stops FastAPI from adding its default `HTTPValidationError` response.
    `Any` mirrors FastAPI's `responses: dict[int | str, dict[str, Any]]` signature.
    """
    return {
        error.status_code: {
            "description": error.title,
            "content": {
                PROBLEM_JSON_MEDIA_TYPE: {
                    "schema": _VALIDATION_PROBLEM_SCHEMA
                    if issubclass(error, ValidationError)
                    else _PROBLEM_SCHEMA
                }
            },
        }
        for error in errors
    }


def problem_response(error: AppError) -> JSONResponse:
    """RFC 9457 problem details response for an application error.

    A `ValidationError` always carries `detail` and `errors` (empty: it does not refer
    to a concrete input datum).
    """
    body: dict[str, object] = {
        "type": "about:blank",
        "title": error.title,
        "status": error.status_code,
    }
    if error.detail:
        body["detail"] = error.detail
    if isinstance(error, ValidationError):
        body.setdefault("detail", REQUEST_VALIDATION_DETAIL)
        body["errors"] = []
    headers = {"WWW-Authenticate": "Bearer"} if isinstance(error, UnauthorizedError) else None
    return JSONResponse(
        body,
        status_code=error.status_code,
        headers=headers,
        media_type=PROBLEM_JSON_MEDIA_TYPE,
    )


def _field_path(loc: Sequence[int | str], error_type: str) -> str:
    """Dotted path of the rejected datum (design D5).

    Body fields go without the `body` prefix; parameters keep `query.`, `path.`,
    `header.`...; an invalid JSON body (whose `loc` holds a position) or an error on the
    whole body is `body`.
    """
    source, *path = loc
    if source == BODY_FIELD:
        if error_type == "json_invalid" or not path:
            return BODY_FIELD
        return ".".join(str(part) for part in path)
    return ".".join(str(part) for part in loc)


def _field_message(error: Mapping[str, Any]) -> str:
    error_type = error.get("type")
    if error_type == "value_error":
        cause = (error.get("ctx") or {}).get("error")
        if isinstance(cause, ValidationError):
            return str(cause.detail or cause.title)
    if error_type == "missing":
        return MISSING_FIELD_MESSAGE
    if error_type == "json_invalid":
        return INVALID_JSON_MESSAGE
    return INVALID_VALUE_MESSAGE


def _field_errors(exc: RequestValidationError) -> list[FieldError]:
    return [
        FieldError(
            field=_field_path(error.get("loc", (BODY_FIELD,)), str(error.get("type"))),
            message=_field_message(error),
        )
        for error in exc.errors()
    ]


async def _app_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AppError)
    return problem_response(exc)


async def _request_validation_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    body = ValidationProblemDetails(
        title=ValidationError.title,
        status=ValidationError.status_code,
        detail=REQUEST_VALIDATION_DETAIL,
        errors=_field_errors(exc),
    )
    return JSONResponse(
        body.model_dump(),
        status_code=ValidationError.status_code,
        media_type=PROBLEM_JSON_MEDIA_TYPE,
    )


def register_error_handlers(app: FastAPI) -> None:
    """Map every `AppError` (and subclasses) and every request validation error (422)
    to its problem+json response."""
    app.add_exception_handler(AppError, _app_error_handler)
    app.add_exception_handler(RequestValidationError, _request_validation_error_handler)
