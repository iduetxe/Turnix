"""The versioned contract must be exactly what the app generates."""

from pathlib import Path

from turnix_back.openapi_export import REGENERATE_COMMAND, render_openapi

# back/tests/contract/test_openapi_in_sync.py -> parents[3] is the repo root
CONTRACT_PATH = Path(__file__).resolve().parents[3] / "docs" / "contracts" / "openapi.yaml"


def test_versioned_openapi_matches_generated() -> None:
    assert CONTRACT_PATH.is_file(), f"{CONTRACT_PATH} no existe. Genéralo con: {REGENERATE_COMMAND}"
    versioned = CONTRACT_PATH.read_text(encoding="utf-8")

    generated = render_openapi()

    assert generated == versioned, (
        f"docs/contracts/openapi.yaml está desactualizado. Regenéralo con: {REGENERATE_COMMAND}"
    )
