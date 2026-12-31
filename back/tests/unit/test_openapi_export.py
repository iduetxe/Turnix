from pathlib import Path

import pytest
import yaml

from turnix_back.openapi_export import (
    API_CONTRACT_VERSION,
    REGENERATE_COMMAND,
    main,
    render_openapi,
)


def test_render_openapi_is_deterministic() -> None:
    first = render_openapi()
    second = render_openapi()

    assert first == second


def test_render_openapi_declares_version_and_paths() -> None:
    document = yaml.safe_load(render_openapi())

    assert document["openapi"] == "3.1.0"
    assert document["info"]["title"] == "Turnix API"
    assert document["info"]["version"] == API_CONTRACT_VERSION == "0.2.0"
    assert {"/health", "/api/v1/ping"} <= set(document["paths"])
    assert document["paths"]["/health"]["get"]["operationId"] == "getHealth"
    assert document["paths"]["/api/v1/ping"]["get"]["operationId"] == "getPing"


def test_render_openapi_declares_relative_server() -> None:
    document = yaml.safe_load(render_openapi())

    assert document["servers"] == [{"url": "/"}]


def test_render_openapi_marks_current_operations_as_public() -> None:
    document = yaml.safe_load(render_openapi())

    securities = [
        document["paths"]["/health"]["get"].get("security"),
        document["paths"]["/api/v1/ping"]["get"].get("security"),
    ]

    assert securities == [[], []]


def test_render_openapi_ends_with_newline() -> None:
    assert render_openapi().endswith("\n")


def test_render_openapi_ignores_app_version(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("APP_VERSION", raising=False)
    baseline = render_openapi()
    monkeypatch.setenv("APP_VERSION", "deadbee")

    with_env = render_openapi()

    assert with_env == baseline


def test_check_returns_zero_when_file_matches(tmp_path: Path) -> None:
    output = tmp_path / "openapi.yaml"
    output.write_text(render_openapi(), encoding="utf-8")

    exit_code = main(["--check", "--output", str(output)])

    assert exit_code == 0


def test_check_returns_one_with_regenerate_hint_when_file_differs(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    output = tmp_path / "openapi.yaml"
    output.write_text(render_openapi().replace("pong", "pang"), encoding="utf-8")

    exit_code = main(["--check", "--output", str(output)])

    assert exit_code == 1
    assert capsys.readouterr().err.strip() == (
        "docs/contracts/openapi.yaml está desactualizado. Regenéralo con: "
        "cd back && uv run python -m turnix_back.openapi_export"
    )
    assert REGENERATE_COMMAND == "cd back && uv run python -m turnix_back.openapi_export"


def test_check_returns_one_when_file_missing(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    output = tmp_path / "openapi.yaml"

    exit_code = main(["--check", "--output", str(output)])

    assert exit_code == 1
    assert REGENERATE_COMMAND in capsys.readouterr().err
    assert not output.exists()


def test_check_does_not_modify_differing_file(tmp_path: Path) -> None:
    output = tmp_path / "openapi.yaml"
    output.write_text("stale\n", encoding="utf-8")

    main(["--check", "--output", str(output)])

    assert output.read_text(encoding="utf-8") == "stale\n"


def test_export_writes_generated_file(tmp_path: Path) -> None:
    output = tmp_path / "nested" / "openapi.yaml"

    exit_code = main(["--output", str(output)])

    assert exit_code == 0
    assert output.read_text(encoding="utf-8") == render_openapi()
