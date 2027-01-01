"""Field normalization rules. The only definition: nobody else reimplements them."""

import unicodedata

from email_validator import EmailNotValidError, validate_email

from turnix_back.core.errors import ValidationError

INVALID_EMAIL_MESSAGE = "El email no tiene un formato válido."
EMPTY_NAME_MESSAGE = "El nombre no puede estar vacío."
FORBIDDEN_NAME_CHARACTERS_MESSAGE = "El nombre contiene caracteres no permitidos."
SERVICE_NAME_MAX_LENGTH = 100
SERVICE_NAME_TOO_LONG_MESSAGE = (
    f"El nombre no puede superar los {SERVICE_NAME_MAX_LENGTH} caracteres."
)
# Unicode categories rejected in a Service name: control (Cc) and invisible format (Cf).
_FORBIDDEN_CATEGORIES = frozenset({"Cc", "Cf"})


def normalize_email(value: str) -> str:
    """Lowercase, remove every whitespace character and validate the format.

    Deliverability (DNS) is not checked.
    """
    email = "".join(char for char in value.lower() if not char.isspace())
    try:
        validate_email(email, check_deliverability=False)
    except EmailNotValidError as exc:
        raise ValidationError(INVALID_EMAIL_MESSAGE) from exc
    return email


def normalize_name(value: str) -> str:
    """Strip outer whitespace (inner whitespace is kept); empty is rejected."""
    name = value.strip()
    if not name:
        raise ValidationError(EMPTY_NAME_MESSAGE)
    return name


def normalize_service_name(value: str) -> str:
    """Name of a Service (design D3), checked in this order:

    1. strip outer whitespace (inner whitespace is kept);
    2. empty → rejected;
    3. any control (`Cc`) or invisible format (`Cf`) character → rejected;
    4. longer than 100 characters (measured after the strip) → rejected.
    """
    name = value.strip()
    if not name:
        raise ValidationError(EMPTY_NAME_MESSAGE)
    if any(unicodedata.category(char) in _FORBIDDEN_CATEGORIES for char in name):
        raise ValidationError(FORBIDDEN_NAME_CHARACTERS_MESSAGE)
    if len(name) > SERVICE_NAME_MAX_LENGTH:
        raise ValidationError(SERVICE_NAME_TOO_LONG_MESSAGE)
    return name
