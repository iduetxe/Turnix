"""Tests de back/scripts/back-version.sh (spec continuous-delivery, "Versión
publicada del back"; design D2 y D8 de back-deploy-pipeline)."""

import pytest

from tests.unit.scripts.conftest import SCRIPTS_DIR, SampleRepo, ScriptRunner

SCRIPT = SCRIPTS_DIR / "back-version.sh"

PYPROJECT_OK = """[build-system]
requires = ["hatchling"]

[project]
name = "turnix-back"
version = "0.3.0"
requires-python = ">=3.12"

[tool.x]
version = "9.9.9"
"""


def test_prints_version_and_sha7_when_project_has_version(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    # Arrange
    sample_repo.write_pyproject(PYPROJECT_OK)

    # Act
    result = runner.run(SCRIPT, str(sample_repo.root), env={"FAKE_GIT_SHA": "3f2c1ab"})

    # Assert
    assert (result.returncode, result.stdout) == (0, "0.3.0-3f2c1ab\n")


def test_queries_short_sha_of_head_when_computing_version(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    sample_repo.write_pyproject(PYPROJECT_OK)

    result = runner.run(SCRIPT, str(sample_repo.root))

    assert result.calls == [f"git -C {sample_repo.root} rev-parse --short=7 HEAD"]


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(
            '[tool.x]\nversion = "9.9.9"\n\n[project]\nname = "turnix-back"\nversion = "0.3.0"',
            id="otra-seccion-antes",
        ),
        pytest.param(
            '[project]\nname = "turnix-back"\nversion = "0.3.0"\n\n[tool.x]\nversion = "9.9.9"',
            id="otra-seccion-despues",
        ),
    ],
)
def test_ignores_version_of_other_section_when_project_has_version(
    runner: ScriptRunner, sample_repo: SampleRepo, content: str
) -> None:
    sample_repo.write_pyproject(content)

    result = runner.run(SCRIPT, str(sample_repo.root))

    assert (result.returncode, result.stdout) == (0, "0.3.0-3f2c1ab\n")


def test_accepts_single_quotes_and_spaces_when_reading_version(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    sample_repo.write_pyproject("[project]\nname = 'turnix-back'\nversion   =   '1.2.3'")

    result = runner.run(SCRIPT, str(sample_repo.root))

    assert result.stdout == "1.2.3-3f2c1ab\n"


def test_fails_naming_pyproject_when_project_has_no_version(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    sample_repo.write_pyproject('[project]\nname = "turnix-back"\n\n[tool.x]\nversion = "9.9.9"')

    result = runner.run(SCRIPT, str(sample_repo.root))

    assert result.returncode != 0
    assert "back/pyproject.toml" in result.stderr
    assert result.stdout == ""


def test_fails_naming_pyproject_when_file_is_missing(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    result = runner.run(SCRIPT, str(sample_repo.root))

    assert result.returncode != 0
    assert "back/pyproject.toml" in result.stderr


def test_fails_without_output_when_git_fails(runner: ScriptRunner, sample_repo: SampleRepo) -> None:
    sample_repo.write_pyproject(PYPROJECT_OK)

    result = runner.run(SCRIPT, str(sample_repo.root), env={"FAKE_GIT_FAIL": "1"})

    assert result.returncode != 0
    assert result.calls == [f"git -C {sample_repo.root} rev-parse --short=7 HEAD"]
    assert result.stdout == ""


def test_fails_when_version_is_not_a_valid_docker_tag(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    sample_repo.write_pyproject(PYPROJECT_OK)

    result = runner.run(SCRIPT, str(sample_repo.root), env={"FAKE_GIT_SHA": "abc/../x"})

    assert result.returncode != 0
    assert "etiqueta" in result.stderr
    assert result.stdout == ""


def test_uses_repo_containing_script_when_called_without_arguments(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    # Copia del script en back/scripts/ de un repositorio de ejemplo: la raíz es sample_repo.
    sample_repo.write_pyproject(PYPROJECT_OK)

    result = runner.run(sample_repo.scripts_dir / "back-version.sh")

    assert (result.returncode, result.stdout) == (0, "0.3.0-3f2c1ab\n")
    assert result.calls == [f"git -C {sample_repo.root} rev-parse --short=7 HEAD"]


def test_fails_with_usage_when_given_too_many_arguments(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    result = runner.run(SCRIPT, str(sample_repo.root), "extra")

    assert result.returncode == 2
    assert "Uso:" in result.stderr
