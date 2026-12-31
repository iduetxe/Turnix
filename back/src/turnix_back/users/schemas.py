"""Input/output models of the `users` module (aligned with docs/contracts/openapi.yaml)."""

import uuid

from pydantic import BaseModel, ConfigDict

from turnix_back.core.types import Email, PersonName


class CurrentUser(BaseModel):
    """Authenticated, active user resolved from the database (not from token claims)."""

    model_config = ConfigDict(frozen=True)

    id: uuid.UUID
    name: PersonName
    email: Email
    is_super_admin: bool


class MeResponse(BaseModel):
    """`GET /api/v1/me`: data of the authenticated user stored in the back."""

    name: str
    email: str
    is_super_admin: bool


class SuperAdminResult(BaseModel):
    """Outcome of `create-superadmin` (design D8). Never carries passwords or tokens."""

    model_config = ConfigDict(frozen=True)

    email: str
    name: str
    created: bool  # True if the database row was created by this run
    is_active: bool  # False → the user is deactivated and cannot sign in
    password_link: str  # for the user to set their password in Firebase
