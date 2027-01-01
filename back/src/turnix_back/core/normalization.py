"""Field normalization rules. The only definition: nobody else reimplements them."""

from email_validator import EmailNotValidError, validate_email

from turnix_back.core.errors import ValidationError

INVALID_EMAIL_MESSAGE = "El email no tiene un formato válido."
EMPTY_NAME_MESSAGE = "El nombre no puede estar vacío."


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
