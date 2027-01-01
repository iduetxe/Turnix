"""Errors of the `users` module (mapped to HTTP centrally by `core.errors`)."""

from turnix_back.core.errors import ConflictError, ForbiddenError

USER_ACCESS_DENIED_DETAIL = "Tu usuario no tiene acceso a Turnix."
SUPER_ADMIN_REQUIRED_DETAIL = "Esta operación está reservada a superadministradores."
EMAIL_LINKED_TO_OTHER_ACCOUNT_DETAIL = (
    "Ya existe un usuario con ese email vinculado a otra cuenta de Firebase. "
    "No se ha cambiado nada: revisa la incoherencia antes de repetir el alta."
)
ACCOUNT_LINKED_TO_OTHER_EMAIL_DETAIL = (
    "La cuenta de Firebase de ese email ya está vinculada a un usuario con otro email. "
    "No se ha cambiado nada: revisa la incoherencia antes de repetir el alta."
)


class UserAccessDeniedError(ForbiddenError):
    """Valid identity, but no user in the database or the user is deactivated (403).

    Both cases share the message, so the response does not reveal which one applies.
    """

    def __init__(self) -> None:
        super().__init__(USER_ACCESS_DENIED_DETAIL)


class SuperAdminRequiredError(ForbiddenError):
    """Active user without `is_super_admin` calling a `SuperAdmin` operation (403)."""

    def __init__(self) -> None:
        super().__init__(SUPER_ADMIN_REQUIRED_DETAIL)


class SuperAdminIdentityConflictError(ConflictError):
    """The database and Firebase disagree on who owns the email (design D8).

    A human must review it; `create-superadmin` changes nothing.
    """
