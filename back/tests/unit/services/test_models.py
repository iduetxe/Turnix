"""services/_models.py without a database: defaults, types and tables (design D2)."""

from sqlalchemy import Column, Table

from turnix_back.core.database import Base
from turnix_back.core.types import ServiceNameType
from turnix_back.services._models import Service, ServiceMembership
from turnix_back.services.schemas import ServiceRole


def _column(table: Table, name: str) -> Column[object]:
    column: Column[object] = table.c[name]
    return column


def _defaults(table: Table, name: str) -> tuple[object, str]:
    column = _column(table, name)
    assert column.default is not None
    assert column.server_default is not None
    return column.default.arg, str(column.server_default.arg)  # type: ignore[attr-defined]


def test_service_is_active_defaults_to_true() -> None:
    assert _defaults(Service.__table__, "is_active") == (True, "true")


def test_membership_is_active_defaults_to_true() -> None:
    assert _defaults(ServiceMembership.__table__, "is_active") == (True, "true")


def test_service_name_uses_service_name_type() -> None:
    assert isinstance(_column(Service.__table__, "name").type, ServiceNameType)


def test_service_name_is_not_unique() -> None:
    assert not _column(Service.__table__, "name").unique


def test_service_role_has_exactly_admin_and_worker() -> None:
    assert [role.value for role in ServiceRole] == ["admin", "worker"]


def test_membership_primary_key_is_user_and_service() -> None:
    columns = [column.name for column in ServiceMembership.__table__.primary_key.columns]

    assert columns == ["user_id", "service_id"]


def test_membership_foreign_keys_point_to_users_and_services() -> None:
    targets = {
        fk.parent.name: fk.target_fullname for fk in ServiceMembership.__table__.foreign_keys
    }

    assert targets == {"user_id": "users.id", "service_id": "services.id"}


def test_membership_service_id_is_indexed() -> None:
    assert _column(ServiceMembership.__table__, "service_id").index


def test_metadata_includes_services_tables() -> None:
    assert {"services", "service_memberships"} <= set(Base.metadata.tables)


def test_every_column_is_not_null() -> None:
    nullable = [
        f"{table.name}.{column.name}"
        for table in (Service.__table__, ServiceMembership.__table__)
        for column in table.columns
        if column.nullable
    ]

    assert nullable == []
