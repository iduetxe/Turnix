"""core/database.py and Alembic against the local `db-test` PostgreSQL (Docker)."""

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, inspect, text
from sqlalchemy.orm import Session

pytestmark = pytest.mark.integration


def test_select_one(db_session: Session) -> None:
    assert db_session.execute(text("SELECT 1")).scalar_one() == 1


def test_database_is_postgres_17(db_session: Session) -> None:
    version = db_session.execute(text("SHOW server_version_num")).scalar_one()

    assert int(version) // 10000 == 17


def test_migrations_upgrade_downgrade_upgrade(
    migrated_engine: Engine, alembic_config: Config
) -> None:
    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, "head")

    assert "alembic_version" in inspect(migrated_engine).get_table_names()
