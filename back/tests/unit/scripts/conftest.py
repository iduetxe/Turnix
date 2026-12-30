"""Utilidades de los tests de back/scripts/ (design D8 de back-deploy-pipeline).

Los scripts se ejecutan con `subprocess` y un PATH temporal que solo contiene
herramientas falsas (`git`, `docker`, `gcloud`). Cada herramienta falsa registra
su invocación ("<herramienta> <args>") en el fichero de `FAKE_LOG`. Sin red ni
credenciales: nada se ejecuta contra Google Cloud.

Comportamiento de las herramientas falsas, controlable por variables de entorno:
  FAKE_DOCKER_BUILD_FAIL=1  `docker build` termina con 1
  FAKE_GIT_SHA              salida de `git rev-parse --short=7 HEAD` (por defecto 3f2c1ab)
  FAKE_GIT_FAIL=1           `git` termina con 128
"""

import shutil
import subprocess
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

import pytest

BACK_DIR = Path(__file__).resolve().parents[3]
REPO_ROOT = BACK_DIR.parent
SCRIPTS_DIR = BACK_DIR / "scripts"
SCRIPT_NAMES = ("back-version.sh", "deploy-back.sh")
TOOLS = ("docker", "gcloud", "git")

_FAKE_TOOL = """#!{bash}
printf '%s %s\\n' "{tool}" "$*" >>"$FAKE_LOG"
if [[ "{tool}" == docker && "${{1:-}}" == build && "${{FAKE_DOCKER_BUILD_FAIL:-0}}" == 1 ]]; then
  printf 'error de build simulado\\n' >&2
  exit 1
fi
if [[ "{tool}" == git && "${{FAKE_GIT_FAIL:-0}}" == 1 ]]; then
  printf 'fatal: not a git repository\\n' >&2
  exit 128
fi
if [[ "{tool}" == git && "$*" == *"rev-parse --short=7 HEAD"* ]]; then
  printf '%s\\n' "${{FAKE_GIT_SHA:-3f2c1ab}}"
fi
exit 0
"""


def _bash() -> str:
    bash = shutil.which("bash")
    if bash is None:  # pragma: no cover - el runner siempre tiene bash
        pytest.fail("bash no está en el PATH: los tests de back/scripts/ lo necesitan")
    return bash


@dataclass
class ScriptResult:
    returncode: int
    stdout: str
    stderr: str
    calls: list[str]

    @property
    def output(self) -> str:
        return self.stdout + self.stderr


@dataclass
class ScriptRunner:
    """Ejecuta un script de back/scripts/ con herramientas falsas en el PATH."""

    work_dir: Path
    bash: str

    def bin_dir(self, tools: Iterable[str] = TOOLS) -> Path:
        selected = tuple(sorted(tools))
        bin_dir = self.work_dir / ("bin-" + "-".join(selected) if selected else "bin-empty")
        if not bin_dir.exists():
            bin_dir.mkdir(parents=True)
            for tool in selected:
                fake = bin_dir / tool
                fake.write_text(_FAKE_TOOL.format(bash=self.bash, tool=tool))
                fake.chmod(0o755)
        return bin_dir

    def run(
        self,
        script: Path,
        *args: str,
        tools: Iterable[str] = TOOLS,
        env: dict[str, str] | None = None,
    ) -> ScriptResult:
        log = self.work_dir / "calls.log"
        log.write_text("")
        completed = subprocess.run(
            [self.bash, str(script), *args],
            env={"PATH": str(self.bin_dir(tools)), "FAKE_LOG": str(log), **(env or {})},
            capture_output=True,
            text=True,
            check=False,
            timeout=30,
        )
        return ScriptResult(
            returncode=completed.returncode,
            stdout=completed.stdout,
            stderr=completed.stderr,
            calls=log.read_text().splitlines(),
        )


@dataclass
class SampleRepo:
    """Repositorio de ejemplo con copia de los scripts y su propio back/pyproject.toml."""

    root: Path

    @property
    def scripts_dir(self) -> Path:
        return self.root / "back" / "scripts"

    @property
    def pyproject(self) -> Path:
        return self.root / "back" / "pyproject.toml"

    def write_pyproject(self, content: str) -> None:
        self.pyproject.write_text(content + "\n")


@pytest.fixture
def runner(tmp_path: Path) -> ScriptRunner:
    work_dir = tmp_path / "work"
    work_dir.mkdir()
    return ScriptRunner(work_dir=work_dir, bash=_bash())


@pytest.fixture
def sample_repo(tmp_path: Path) -> SampleRepo:
    repo = SampleRepo(root=tmp_path / "sample-repo")
    repo.scripts_dir.mkdir(parents=True)
    for name in SCRIPT_NAMES:
        source = SCRIPTS_DIR / name
        if source.is_file():
            shutil.copy2(source, repo.scripts_dir / name)
    return repo
