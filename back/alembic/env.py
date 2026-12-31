"""Alembic environment.

- The connection comes from `turnix_back.core.database` (Cloud SQL connector or
  `DATABASE_URL`), never from alembic.ini. Tests can pass an open connection in
  `config.attributes["connection"]`.
- Imports the `_models` of every module of `turnix_back` so that `Base.metadata`
  is complete. This file lives outside the `turnix_back` package, so it does not
  break the private-modules rule (back/AGENTS.md, «Reglas entre módulos»).
"""

import importlib
import importlib.util
import pkgutil

from alembic import context
from sqlalchemy.engine import Connection

import turnix_back
from turnix_back.core.database import Base, get_engine

MODELS_MODULE = "_models"


def import_all_models() -> None:
    """Import `turnix_back.<module>._models` for every module that has one."""
    for module in pkgutil.iter_modules(turnix_back.__path__):
        if not module.ispkg:
            continue
        name = f"{turnix_back.__name__}.{module.name}.{MODELS_MODULE}"
        if importlib.util.find_spec(name) is not None:
            importlib.import_module(name)


import_all_models()
target_metadata = Base.metadata
config = context.config


def _run(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_offline() -> None:
    """Render SQL without a database (`alembic upgrade head --sql`)."""
    context.configure(
        dialect_name="postgresql",
        target_metadata=target_metadata,
        literal_binds=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connection: Connection | None = config.attributes.get("connection")
    if connection is not None:
        _run(connection)
        return
    with get_engine().connect() as engine_connection:
        _run(engine_connection)


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
