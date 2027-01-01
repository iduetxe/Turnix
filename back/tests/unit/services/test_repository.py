"""services/_repository.py without a database: a mocked `Session` captures the queries.

The queries run against PostgreSQL in tests/integration/services/test_repository.py.
"""

from unittest.mock import MagicMock

from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session
from sqlalchemy.sql import Executable

from tests.factories import LUIS_ID, make_service
from turnix_back.services._repository import ServiceRepository

ORDER_BY = "ORDER BY lower(services.name), services.created_at, services.id"


def _sql(statement: Executable) -> str:
    return str(
        statement.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True})  # type: ignore[attr-defined]
    )


def _query(call: str) -> str:
    session = MagicMock(spec=Session)
    repository = ServiceRepository(session)
    if call == "list_active":
        repository.list_active()
    else:
        repository.list_active_for_user(LUIS_ID)
    return _sql(session.scalars.call_args.args[0])


def test_add_adds_and_flushes_without_commit() -> None:
    session = MagicMock(spec=Session)
    service = make_service()

    ServiceRepository(session).add(service)

    session.add.assert_called_once_with(service)
    session.flush.assert_called_once_with()
    session.commit.assert_not_called()


def test_list_active_filters_active_services() -> None:
    assert "services.is_active IS true" in _query("list_active")


def test_list_active_orders_by_lower_name_created_at_and_id() -> None:
    assert _query("list_active").endswith(ORDER_BY)


def test_list_active_does_not_join_memberships() -> None:
    assert "service_memberships" not in _query("list_active")


def test_list_active_for_user_filters_by_user_and_active_membership() -> None:
    sql = _query("list_active_for_user")

    assert "service_memberships.user_id = '00000000-0000-4000-8000-000000000002'" in sql
    assert "service_memberships.is_active IS true" in sql
    assert "services.is_active IS true" in sql


def test_list_active_for_user_orders_like_list_active() -> None:
    assert _query("list_active_for_user").endswith(ORDER_BY)
