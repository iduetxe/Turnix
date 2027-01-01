import uuid
from collections.abc import Iterator
from datetime import UTC
from typing import Any

import pytest
from google.cloud.sql.connector import IPTypes
from sqlalchemy import DateTime, Uuid
from sqlalchemy.orm import DeclarativeBase

from turnix_back.core import database
from turnix_back.core.config import Settings
from turnix_back.core.database import (
    Base,
    DatabaseConfigurationError,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    build_engine,
    utc_now,
)

INSTANCE = "turnix-dev:europe-southwest1:turnix-dev-db"
DB_USER = "turnix-dev-back@turnix-dev.iam"
DB_NAME = "turnix"
LOCAL_URL = "postgresql+pg8000://turnix:turnix@localhost:5432/turnix"
DB_ENV_VARS = ("DB_INSTANCE_CONNECTION_NAME", "DB_NAME", "DB_USER", "DATABASE_URL")


class FakeConnector:
    def __init__(self, **kwargs: Any) -> None:
        self.init_kwargs = kwargs
        self.connect_calls: list[tuple[str, str, dict[str, Any]]] = []
        self.closed = False

    def connect(self, instance_connection_string: str, driver: str, **kwargs: Any) -> object:
        self.connect_calls.append((instance_connection_string, driver, kwargs))
        return object()

    def close(self) -> None:
        self.closed = True


@pytest.fixture(autouse=True)
def _no_db_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in DB_ENV_VARS:
        monkeypatch.delenv(name, raising=False)
    yield
    database.dispose_engine()


def _connector_settings() -> Settings:
    return Settings(db_instance_connection_name=INSTANCE, db_user=DB_USER, db_name=DB_NAME)


def test_settings_read_database_variables(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DB_INSTANCE_CONNECTION_NAME", INSTANCE)
    monkeypatch.setenv("DB_USER", DB_USER)
    monkeypatch.setenv("DB_NAME", DB_NAME)
    monkeypatch.setenv("DATABASE_URL", LOCAL_URL)

    settings = Settings()

    assert (
        settings.db_instance_connection_name,
        settings.db_user,
        settings.db_name,
        settings.database_url,
    ) == (INSTANCE, DB_USER, DB_NAME, LOCAL_URL)


def test_engine_with_instance_uses_private_iam_connector() -> None:
    connectors: list[FakeConnector] = []

    def factory(**kwargs: Any) -> FakeConnector:
        connectors.append(FakeConnector(**kwargs))
        return connectors[-1]

    engine = build_engine(_connector_settings(), connector_factory=factory)
    engine.pool._creator()  # type: ignore[attr-defined]

    (connector,) = connectors
    assert connector.init_kwargs["ip_type"] == IPTypes.PRIVATE
    assert connector.init_kwargs["enable_iam_auth"] is True
    assert connector.connect_calls == [(INSTANCE, "pg8000", {"user": DB_USER, "db": DB_NAME})]


def test_engine_with_instance_has_no_password() -> None:
    engine = build_engine(_connector_settings(), connector_factory=FakeConnector)

    assert (engine.dialect.driver, engine.url.password) == ("pg8000", None)


@pytest.mark.parametrize("missing", ["db_user", "db_name"])
def test_engine_with_instance_requires_user_and_name(missing: str) -> None:
    values = {"db_instance_connection_name": INSTANCE, "db_user": DB_USER, "db_name": DB_NAME}
    values[missing] = ""

    with pytest.raises(DatabaseConfigurationError, match=missing.upper()):
        build_engine(Settings(**values), connector_factory=FakeConnector)


def test_engine_without_instance_uses_database_url() -> None:
    engine = build_engine(Settings(database_url=LOCAL_URL), connector_factory=FakeConnector)

    assert engine.url.render_as_string(hide_password=False) == LOCAL_URL


def test_engine_without_configuration_raises_clear_error() -> None:
    with pytest.raises(
        DatabaseConfigurationError, match=r"DB_INSTANCE_CONNECTION_NAME.*DATABASE_URL"
    ):
        build_engine(Settings(), connector_factory=FakeConnector)


def test_engine_is_created_lazily_on_first_use(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", LOCAL_URL)

    first = database.get_engine()

    assert database.get_engine() is first


def test_get_session_yields_session_bound_to_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", LOCAL_URL)

    generator = database.get_session()
    session = next(generator)

    assert session.get_bind() is database.get_engine()
    generator.close()


def test_session_scope_closes_session_and_propagates_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DATABASE_URL", LOCAL_URL)
    closed: list[bool] = []

    def fail_inside_scope() -> None:
        with database.session_scope() as session:
            monkeypatch.setattr(session, "close", lambda: closed.append(True))
            raise RuntimeError

    with pytest.raises(RuntimeError):
        fail_inside_scope()

    assert closed == [True]


class _IsolatedBase(DeclarativeBase):
    """Separate registry so test models never reach the app's `Base.metadata`."""


def test_base_is_declarative_with_metadata() -> None:
    assert issubclass(Base, DeclarativeBase)
    assert Base.metadata is not None


def test_mixins_define_uuid_id_and_utc_timestamps() -> None:
    class SampleWithMixins(UUIDPrimaryKeyMixin, TimestampMixin, _IsolatedBase):
        __tablename__ = "sample_with_mixins"

    table = SampleWithMixins.__table__

    created_at = table.c.created_at

    assert isinstance(table.c.id.type, Uuid)
    assert table.c.id.primary_key
    assert isinstance(created_at.type, DateTime)
    assert created_at.type.timezone
    assert not created_at.nullable
    assert isinstance(table.c.updated_at.type, DateTime)
    assert table.c.updated_at.onupdate is not None


def test_uuid_default_generates_uuid4() -> None:
    class SampleWithUuid(UUIDPrimaryKeyMixin, _IsolatedBase):
        __tablename__ = "sample_with_uuid"

    default = SampleWithUuid.__table__.c.id.default

    value = default.arg(None)  # type: ignore[union-attr]

    assert isinstance(value, uuid.UUID)
    assert value.version == 4


def test_utc_now_is_timezone_aware_utc() -> None:
    assert utc_now().tzinfo is UTC
