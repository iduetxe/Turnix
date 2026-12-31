import pytest

from turnix_back.core.errors import ValidationError
from turnix_back.core.normalization import normalize_email, normalize_name


def test_normalize_email_lowercases_and_strips_outer_spaces() -> None:
    assert normalize_email("  Ana.Perez@Example.COM ") == "ana.perez@example.com"


def test_normalize_email_removes_inner_spaces_and_tabs() -> None:
    assert normalize_email("ana .perez@exam\tple.com") == "ana.perez@example.com"


def test_normalize_email_removes_non_breaking_spaces() -> None:
    assert normalize_email("ana.perez\u00a0@example.com\u00a0") == "ana.perez@example.com"


@pytest.mark.parametrize("value", ["ana.perez@", "   ", "", "ana.perez", "@example.com"])
def test_normalize_email_rejects_invalid_format(value: str) -> None:
    with pytest.raises(ValidationError):
        normalize_email(value)


def test_normalize_email_does_not_check_deliverability() -> None:
    assert normalize_email("ana.perez@dominio-ficticio-sin-dns-turnix.es") == (
        "ana.perez@dominio-ficticio-sin-dns-turnix.es"
    )


def test_normalize_name_strips_outer_spaces() -> None:
    assert normalize_name("  Ana Pérez Ficticia  ") == "Ana Pérez Ficticia"


def test_normalize_name_keeps_inner_spaces() -> None:
    assert normalize_name("Ana  Pérez") == "Ana  Pérez"


@pytest.mark.parametrize("value", ["   ", "", "\t\u00a0"])
def test_normalize_name_rejects_empty(value: str) -> None:
    with pytest.raises(ValidationError):
        normalize_name(value)
