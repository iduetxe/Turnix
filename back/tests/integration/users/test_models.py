"""users table against the local `db-test` PostgreSQL: constraints, defaults, normalization."""

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from turnix_back.core.database import Base
from turnix_back.users._models import User

pytestmark = pytest.mark.integration


def _user(uid: str = "uid-ficticio-001", email: str = "ana.perez@example.com") -> User:
    return User(firebase_uid=uid, email=email, name="Ana Pérez Ficticia")


def test_repeated_email_is_rejected(db_session: Session) -> None:
    db_session.add(_user(uid="uid-ficticio-001"))
    db_session.flush()
    db_session.add(_user(uid="uid-ficticio-002"))

    with pytest.raises(IntegrityError):
        db_session.flush()


def test_repeated_email_with_other_spelling_is_rejected(db_session: Session) -> None:
    db_session.add(_user(uid="uid-ficticio-001"))
    db_session.flush()
    db_session.add(_user(uid="uid-ficticio-002", email=" ANA.PEREZ@example.com "))

    with pytest.raises(IntegrityError):
        db_session.flush()


def test_repeated_uid_is_rejected(db_session: Session) -> None:
    db_session.add(_user(email="ana.perez@example.com"))
    db_session.flush()
    db_session.add(_user(email="otra.persona@example.com"))

    with pytest.raises(IntegrityError):
        db_session.flush()


def test_email_is_stored_normalized(db_session: Session) -> None:
    db_session.add(_user(email="  Ana.Perez@EXAMPLE.com "))
    db_session.flush()

    stored = db_session.execute(text("SELECT email FROM users")).scalar_one()

    assert stored == "ana.perez@example.com"


def test_name_is_stored_trimmed(db_session: Session) -> None:
    db_session.add(
        User(firebase_uid="uid-ficticio-001", email="a@example.com", name="  Ana  Pérez ")
    )
    db_session.flush()

    assert db_session.execute(text("SELECT name FROM users")).scalar_one() == "Ana  Pérez"


def test_server_defaults_apply_on_raw_insert(db_session: Session) -> None:
    db_session.execute(
        text(
            "INSERT INTO users (id, firebase_uid, email, name, created_at, updated_at) "
            "VALUES (gen_random_uuid(), :uid, :email, :name, now(), now())"
        ),
        {"uid": "uid-ficticio-001", "email": "ana.perez@example.com", "name": "Ana"},
    )

    row = db_session.execute(
        text("SELECT is_active, is_super_admin, created_at, updated_at FROM users")
    ).one()

    assert (row.is_active, row.is_super_admin) == (True, False)
    assert row.created_at.utcoffset() is not None
    assert row.updated_at.utcoffset() is not None


def test_orm_defaults_apply_on_insert(db_session: Session) -> None:
    db_session.add(_user())
    db_session.flush()

    user = db_session.scalars(select(User)).one()

    assert (user.is_active, user.is_super_admin) == (True, False)


def test_unique_constraints_exist(db_session: Session) -> None:
    uniques = inspect(db_session.connection()).get_unique_constraints("users")

    assert sorted(tuple(u["column_names"]) for u in uniques) == [("email",), ("firebase_uid",)]


def test_migration_matches_model(db_session: Session) -> None:
    context = MigrationContext.configure(db_session.connection())

    diff = [
        change
        for change in compare_metadata(context, Base.metadata)
        if "alembic_version" not in str(change)
    ]

    assert diff == []
