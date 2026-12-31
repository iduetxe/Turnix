"""CLI subcommands of the `users` module (registered by `turnix_back.cli`).

`create-superadmin --email --name` (design D8): creates or promotes the first
`SuperAdmin`, idempotently, and prints the link for the user to set their password.
There is no password option, and the output never contains passwords or tokens.
Composition: `core.database.session_scope()` → `_repository` → `service`, as in
`dependencies.py` for FastAPI.
"""

import argparse
import sys

from turnix_back.core.database import session_scope
from turnix_back.core.errors import AppError
from turnix_back.core.firebase import get_identity_provider
from turnix_back.users._repository import UserRepository
from turnix_back.users.schemas import SuperAdminResult
from turnix_back.users.service import UserService

CREATE_SUPERADMIN = "create-superadmin"
DEACTIVATED_WARNING = (
    "Aviso: el usuario está desactivado. Es superadministrador, pero no podrá acceder "
    "a Turnix hasta que se reactive."
)


def register(subparsers: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Add the `users` subcommands to the root CLI."""
    parser = subparsers.add_parser(
        CREATE_SUPERADMIN,
        help="Crea (o promueve) un superadministrador. Idempotente.",
        description=(
            "Crea el usuario en Firebase (sin contraseña) y en la base de datos con "
            "is_super_admin = true, o lo promueve si ya existe, y muestra el enlace para "
            "que fije su contraseña. Nunca recibe ni muestra contraseñas."
        ),
    )
    parser.add_argument("--email", required=True, help="Email del superadministrador.")
    parser.add_argument("--name", required=True, help="Nombre completo del superadministrador.")
    parser.set_defaults(handler=run_create_superadmin)


def run_create_superadmin(args: argparse.Namespace) -> int:
    try:
        with session_scope() as session:
            service = UserService(
                UserRepository(session), session, identity_provider=get_identity_provider()
            )
            result = service.create_superadmin(args.email, args.name)
    except AppError as error:
        print(f"Error: {error.detail or error.title}", file=sys.stderr)
        return 1
    _print_result(result)
    return 0


def _print_result(result: SuperAdminResult) -> None:
    action = "creado" if result.created else "ya existía; queda como superadministrador"
    print(f"Superadministrador {action}: {result.name} <{result.email}>")
    if not result.is_active:
        print(DEACTIVATED_WARNING)
    print(
        f"Enlace para fijar la contraseña (personal; compártelo en privado): {result.password_link}"
    )
