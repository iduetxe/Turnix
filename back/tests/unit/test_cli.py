"""Root CLI (`turnix-back` / `python -m turnix_back.cli`)."""

import subprocess
import sys

import pytest

from turnix_back import cli


def test_help_lists_module_commands(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as raised:
        cli.main(["--help"])

    assert raised.value.code == 0
    assert "create-superadmin" in capsys.readouterr().out


def test_command_is_required() -> None:
    with pytest.raises(SystemExit) as raised:
        cli.main([])

    assert raised.value.code != 0


def test_runs_as_python_module() -> None:
    completed = subprocess.run(
        [sys.executable, "-m", "turnix_back.cli", "--help"],
        capture_output=True,
        text=True,
        check=False,
    )

    assert completed.returncode == 0
    assert "create-superadmin" in completed.stdout
