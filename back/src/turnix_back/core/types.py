"""Normalized field types for schemas/CLI (Pydantic) and columns (SQLAlchemy).

Both delegate to `core.normalization`, the single definition of the rules.
Column types normalize in `process_bind_param`, so writes and query parameters
(`WHERE email = :x`) are normalized alike.
"""

from collections.abc import Callable
from typing import Annotated

from pydantic import BeforeValidator
from sqlalchemy import Dialect, Text
from sqlalchemy.types import TypeDecorator

from turnix_back.core.normalization import normalize_email, normalize_name


def _str_only(normalize: Callable[[str], str]) -> Callable[[object], object]:
    """Normalize strings; leave other inputs for Pydantic's own `str` validation."""

    def validator(value: object) -> object:
        return normalize(value) if isinstance(value, str) else value

    return validator


Email = Annotated[str, BeforeValidator(_str_only(normalize_email))]
PersonName = Annotated[str, BeforeValidator(_str_only(normalize_name))]


class EmailType(TypeDecorator[str]):
    """`text` column holding a normalized email."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value: str | None, dialect: Dialect) -> str | None:
        return None if value is None else normalize_email(value)


class PersonNameType(TypeDecorator[str]):
    """`text` column holding a normalized person name."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value: str | None, dialect: Dialect) -> str | None:
        return None if value is None else normalize_name(value)
