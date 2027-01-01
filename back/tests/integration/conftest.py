"""Integration fixtures against the local `db-test` PostgreSQL (docker compose).

- The connection comes from `TEST_DATABASE_URL` (environment or `.env.test`) and must
  point to localhost: tests never touch Cloud SQL or any remote database.
- The first test that needs the database checks that `db-test` answers; if not, it
  FAILS with a clear message (it is never skipped silently). HTTP-only integration
  tests that do not use these fixtures run without the database.
- Real migrations are applied with `alembic upgrade head` (never `create_all`).
- `db_session` runs each test inside a transaction that is rolled back at the end.
"""

import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, make_url, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from turnix_back.core import database

BACK_DIR = Path(__file__).resolve().parents[2]
ENV_TEST_FILE = BACK_DIR / ".env.test"
ALEMBIC_INI = BACK_DIR / "alembic.ini"
TEST_DATABASE_URL_VAR = "TEST_DATABASE_URL"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
START_DB_HINT = "levanta la base de datos con `docker compose up -d db-test` (desde back/)"


def _read_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            stripped = line.strip()
            if stripped and not stripped.startswith("#") and "=" in stripped:
                key, value = stripped.split("=", 1)
                values[key.strip()] = value.strip()
    return values


def _test_database_url() -> str:
    url = os.environ.get(TEST_DATABASE_URL_VAR) or _read_env_file(ENV_TEST_FILE).get(
        TEST_DATABASE_URL_VAR
    )
    if not url:
        pytest.fail(f"{TEST_DATABASE_URL_VAR} no está definida (ni en el entorno ni en .env.test)")
    host = make_url(url).host
    if host not in LOCAL_HOSTS:
        pytest.fail(f"{TEST_DATABASE_URL_VAR} debe apuntar a localhost (db-test), no a {host!r}")
    return url


@pytest.fixture(scope="session")
def alembic_config() -> Config:
    return Config(str(ALEMBIC_INI))


@pytest.fixture(scope="session")
def migrated_engine(alembic_config: Config) -> Iterator[Engine]:
    """Engine of `core.database` pointed at `db-test`, with migrations at head."""
    with pytest.MonkeyPatch.context() as env:
        env.delenv("DB_INSTANCE_CONNECTION_NAME", raising=False)
        env.setenv("DATABASE_URL", _test_database_url())
        database.dispose_engine()
        engine = database.get_engine()
        try:
            with engine.connect() as connection:
                connection.execute(text("SELECT 1"))
        except SQLAlchemyError as exc:
            database.dispose_engine()
            pytest.fail(
                f"No se puede conectar con db-test: {START_DB_HINT}. ({exc.__class__.__name__})"
            )
        command.upgrade(alembic_config, "head")
        yield engine
        database.dispose_engine()


@pytest.fixture
def db_session(migrated_engine: Engine) -> Iterator[Session]:
    """Session inside an outer transaction rolled back after the test.

    Commits made by the code under test become savepoints, so tests are independent.
    """
    with migrated_engine.connect() as connection:
        transaction = connection.begin()
        session = Session(bind=connection, join_transaction_mode="create_savepoint")
        try:
            yield session
        finally:
            session.close()
            transaction.rollback()
