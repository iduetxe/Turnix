"""users/_models.py without a database: column types, constraints and defaults (design D6)."""

from sqlalchemy import Boolean, Column, DateTime, Text, Uuid

from turnix_back.core.types import EmailType, PersonNameType
from turnix_back.users._models import User


def _column(name: str) -> Column[object]:
    column: Column[object] = User.__table__.c[name]
    return column


def _server_default(name: str) -> str:
    default = _column(name).server_default
    assert default is not None
    return str(default.arg)  # type: ignore[attr-defined]


def test_user_table_is_named_users() -> None:
    assert User.__tablename__ == "users"


def test_is_active_defaults_to_true() -> None:
    column = _column("is_active")

    assert (column.default.arg, _server_default("is_active")) == (True, "true")  # type: ignore[union-attr]


def test_is_super_admin_defaults_to_false() -> None:
    column = _column("is_super_admin")

    assert (column.default.arg, _server_default("is_super_admin")) == (False, "false")  # type: ignore[union-attr]


def test_email_column_uses_email_type() -> None:
    assert isinstance(_column("email").type, EmailType)


def test_name_column_uses_person_name_type() -> None:
    assert isinstance(_column("name").type, PersonNameType)


def test_firebase_uid_and_email_are_unique_and_required() -> None:
    flags = {
        name: (_column(name).unique, _column(name).nullable) for name in ("firebase_uid", "email")
    }

    assert flags == {"firebase_uid": (True, False), "email": (True, False)}


def test_column_types_follow_design() -> None:
    types = {column.name: type(column.type) for column in User.__table__.columns}

    assert types == {
        "id": Uuid,
        "firebase_uid": Text,
        "email": EmailType,
        "name": PersonNameType,
        "is_super_admin": Boolean,
        "is_active": Boolean,
        "created_at": DateTime,
        "updated_at": DateTime,
    }


def test_timestamps_are_timezone_aware() -> None:
    assert all(
        _column(name).type.timezone  # type: ignore[attr-defined]
        for name in ("created_at", "updated_at")
    )


def test_every_column_is_not_null() -> None:
    assert [column.name for column in User.__table__.columns if column.nullable] == []
