from importlib.metadata import version

import pytest

from turnix_back.core.config import Settings


def test_effective_version_uses_app_version_when_set(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_VERSION", "3f2c1ab")

    settings = Settings()

    assert settings.effective_version == "3f2c1ab"


def test_effective_version_falls_back_to_package_version_when_unset(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("APP_VERSION", raising=False)

    settings = Settings()

    assert settings.effective_version == version("turnix-back")


def test_cors_allowed_origins_parses_comma_separated_list(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", "https://a.example,https://b.example")

    settings = Settings()

    assert settings.cors_allowed_origins == ["https://a.example", "https://b.example"]


def test_cors_allowed_origins_defaults_to_localhost_when_unset(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("CORS_ALLOWED_ORIGINS", raising=False)

    settings = Settings()

    assert settings.cors_allowed_origins == ["http://localhost:5173", "http://localhost:4173"]
