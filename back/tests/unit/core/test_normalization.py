import pytest

from turnix_back.core.errors import ValidationError
from turnix_back.core.normalization import (
    normalize_email,
    normalize_name,
    normalize_service_name,
)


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


# --- normalize_service_name (design D3) ----------------------------------------------

EMPTY = "El nombre no puede estar vacío."
FORBIDDEN_CHARACTERS = "El nombre contiene caracteres no permitidos."
TOO_LONG = "El nombre no puede superar los 100 caracteres."


def _rejection(value: str) -> str | None:
    with pytest.raises(ValidationError) as raised:
        normalize_service_name(value)
    return raised.value.detail


def test_normalize_service_name_strips_outer_spaces_and_keeps_inner_ones() -> None:
    assert normalize_service_name("  Urgencias  Ficticias  ") == "Urgencias  Ficticias"


@pytest.mark.parametrize("value", ["", "   "])
def test_normalize_service_name_rejects_empty(value: str) -> None:
    assert _rejection(value) == EMPTY


@pytest.mark.parametrize("value", ["UCI\u0000Ficticia", "UCI\nFicticia", "\u200b"])
def test_normalize_service_name_rejects_control_and_format_characters(value: str) -> None:
    assert _rejection(value) == FORBIDDEN_CHARACTERS


def test_normalize_service_name_accepts_100_characters() -> None:
    assert normalize_service_name("a" * 100) == "a" * 100


def test_normalize_service_name_rejects_101_characters() -> None:
    assert _rejection("a" * 101) == TOO_LONG


def test_normalize_service_name_measures_length_after_trim() -> None:
    assert normalize_service_name("  " + "a" * 100 + "  ") == "a" * 100


def test_normalize_service_name_keeps_accents_and_enye() -> None:
    assert normalize_service_name("Área de Pediatría Ñ Ficticia") == "Área de Pediatría Ñ Ficticia"
