import pydantic
import pytest
from sqlalchemy.dialects import postgresql

from turnix_back.core.errors import ValidationError
from turnix_back.core.types import Email, EmailType, PersonName, PersonNameType


class _Person(pydantic.BaseModel):
    email: Email
    name: PersonName


DIALECT = postgresql.dialect()


def test_pydantic_types_normalize_email_and_name() -> None:
    person = _Person(email="  Ana.Perez@Example.COM ", name="  Ana Pérez Ficticia  ")

    assert (person.email, person.name) == ("ana.perez@example.com", "Ana Pérez Ficticia")


def test_pydantic_email_rejects_invalid_format() -> None:
    with pytest.raises(pydantic.ValidationError):
        _Person(email="ana.perez@", name="Ana")


def test_pydantic_person_name_rejects_empty() -> None:
    with pytest.raises(pydantic.ValidationError):
        _Person(email="ana.perez@example.com", name="   ")


def test_email_type_normalizes_bound_value() -> None:
    bound = EmailType().process_bind_param("ANA.PEREZ@example.com ", DIALECT)

    assert bound == "ana.perez@example.com"


def test_email_type_rejects_invalid_bound_value() -> None:
    with pytest.raises(ValidationError):
        EmailType().process_bind_param("ana.perez@", DIALECT)


def test_person_name_type_normalizes_bound_value() -> None:
    bound = PersonNameType().process_bind_param("  Ana  Pérez ", DIALECT)

    assert bound == "Ana  Pérez"


def test_types_keep_none_bound_value() -> None:
    assert (
        EmailType().process_bind_param(None, DIALECT),
        PersonNameType().process_bind_param(None, DIALECT),
    ) == (None, None)
