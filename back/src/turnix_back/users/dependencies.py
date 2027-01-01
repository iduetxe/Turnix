"""FastAPI composition of the `users` module: session -> repository -> service.

`get_current_user` (design D7) is the authentication dependency of every module:
ID token (`Authorization: Bearer`, security scheme `bearerAuth`) -> verified uid ->
active user in the database. Missing or invalid token -> 401; unknown uid or
deactivated user -> 403. `get_current_super_admin` builds on it for `SuperAdmin`
operations (403 for any other user). Both are applied per endpoint, never to the whole `/api/v1`
router (`/api/v1/ping` is public). Other modules (e.g. the future `auth/`) import it
from here; `users` never imports them back.
"""

from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from turnix_back.core.database import get_session
from turnix_back.core.errors import UnauthorizedError
from turnix_back.core.security import TokenVerifier, VerifiedToken, get_token_verifier
from turnix_back.users._repository import UserRepository
from turnix_back.users.exceptions import SuperAdminRequiredError
from turnix_back.users.schemas import CurrentUser
from turnix_back.users.service import UserService

BEARER_SCHEME_NAME = "bearerAuth"
MISSING_TOKEN_DETAIL = "Falta la cabecera Authorization: Bearer <ID token>."

bearer_scheme = HTTPBearer(
    auto_error=False,
    scheme_name=BEARER_SCHEME_NAME,
    bearerFormat="JWT",
    description="ID token de Firebase del usuario.",
)


def get_user_service(session: Annotated[Session, Depends(get_session)]) -> UserService:
    return UserService(UserRepository(session), session)


def get_verified_token(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    verifier: Annotated[TokenVerifier, Depends(get_token_verifier)],
) -> VerifiedToken:
    """401 unless a valid ID token is sent. Resolved before any database access."""
    if credentials is None:
        raise UnauthorizedError(MISSING_TOKEN_DETAIL)
    return verifier.verify(credentials.credentials)


def get_current_user(
    token: Annotated[VerifiedToken, Depends(get_verified_token)],
    service: Annotated[UserService, Depends(get_user_service)],
) -> CurrentUser:
    """Active user of the verified uid; unknown or deactivated -> 403."""
    return service.get_me(token.uid)


CurrentUserDep = Annotated[CurrentUser, Depends(get_current_user)]


def get_current_super_admin(user: CurrentUserDep) -> CurrentUser:
    """Authenticated, active `SuperAdmin`; any other active user -> 403.

    401/403 of `get_current_user` come first, so the role is checked after identity.
    """
    if not user.is_super_admin:
        raise SuperAdminRequiredError
    return user


SuperAdminDep = Annotated[CurrentUser, Depends(get_current_super_admin)]
