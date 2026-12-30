"""Tests de back/scripts/deploy-back.sh (spec api-deployment, escenarios
"Publicación correcta" y "Versión por defecto"; design D2 y D8 de
back-deploy-pipeline). docker, gcloud y git son falsos: nada llega a GCP."""

import pytest

from tests.unit.scripts.conftest import REPO_ROOT, SCRIPTS_DIR, SampleRepo, ScriptRunner

SCRIPT = SCRIPTS_DIR / "deploy-back.sh"
PROJECT_ID = "turnix-dev-example"
REGION = "europe-southwest1"
IMAGE = f"{REGION}-docker.pkg.dev/{PROJECT_ID}/turnix-dev-images/back"
PYPROJECT_OK = '[project]\nname = "turnix-back"\nversion = "0.3.0"'


@pytest.mark.parametrize("args", [(), (PROJECT_ID,)], ids=["sin-argumentos", "solo-project-id"])
def test_shows_usage_without_calling_tools_when_arguments_are_missing(
    runner: ScriptRunner, args: tuple[str, ...]
) -> None:
    result = runner.run(SCRIPT, *args)

    assert result.returncode == 2
    assert "Uso:" in result.stderr
    assert result.calls == []


@pytest.mark.parametrize(("missing", "not_called"), [("docker", "gcloud"), ("gcloud", "docker")])
def test_fails_naming_tool_when_tool_is_missing(
    runner: ScriptRunner, missing: str, not_called: str
) -> None:
    tools = [tool for tool in ("docker", "gcloud", "git") if tool != missing]

    result = runner.run(SCRIPT, PROJECT_ID, REGION, "3f2c1ab", tools=tools)

    assert result.returncode != 0
    assert f'"{missing}"' in result.stderr
    assert not any(call.startswith(not_called) for call in result.calls)


def test_fails_with_code_2_without_calling_tools_when_version_is_invalid(
    runner: ScriptRunner,
) -> None:
    result = runner.run(SCRIPT, PROJECT_ID, REGION, "v1/../x")

    assert result.returncode == 2
    assert "versión" in result.stderr
    assert result.calls == []


def test_skips_push_and_deploy_when_docker_build_fails(runner: ScriptRunner) -> None:
    result = runner.run(SCRIPT, PROJECT_ID, REGION, "3f2c1ab", env={"FAKE_DOCKER_BUILD_FAIL": "1"})

    assert result.returncode != 0
    assert [call.split(" ")[0:2] for call in result.calls] == [["docker", "build"]]


def test_builds_pushes_and_updates_in_order_when_version_is_given(
    runner: ScriptRunner,
) -> None:
    result = runner.run(SCRIPT, PROJECT_ID, REGION, "3f2c1ab")

    assert result.returncode == 0
    assert result.calls == [
        f"docker build --platform linux/amd64 --build-arg APP_VERSION=3f2c1ab"
        f" -t {IMAGE}:3f2c1ab {REPO_ROOT}/back",
        f"docker push {IMAGE}:3f2c1ab",
        f"gcloud run services update turnix-dev-back --image {IMAGE}:3f2c1ab"
        f" --region {REGION} --project {PROJECT_ID}",
    ]
    assert f"{IMAGE}:3f2c1ab" in result.stdout


def test_uses_back_version_when_version_is_omitted(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    sample_repo.write_pyproject(PYPROJECT_OK)

    result = runner.run(
        sample_repo.scripts_dir / "deploy-back.sh",
        PROJECT_ID,
        REGION,
        env={"FAKE_GIT_SHA": "3f2c1ab"},
    )

    assert result.returncode == 0
    assert result.calls == [
        f"git -C {sample_repo.root} rev-parse --short=7 HEAD",
        f"docker build --platform linux/amd64 --build-arg APP_VERSION=0.3.0-3f2c1ab"
        f" -t {IMAGE}:0.3.0-3f2c1ab {sample_repo.root}/back",
        f"docker push {IMAGE}:0.3.0-3f2c1ab",
        f"gcloud run services update turnix-dev-back --image {IMAGE}:0.3.0-3f2c1ab"
        f" --region {REGION} --project {PROJECT_ID}",
    ]
    assert f"{IMAGE}:0.3.0-3f2c1ab" in result.stdout


def test_skips_docker_and_gcloud_when_pyproject_has_no_version(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    sample_repo.write_pyproject('[project]\nname = "turnix-back"')

    result = runner.run(sample_repo.scripts_dir / "deploy-back.sh", PROJECT_ID, REGION)

    assert result.returncode != 0
    assert "back/pyproject.toml" in result.stderr
    assert not any(call.startswith(("docker", "gcloud")) for call in result.calls)


def test_skips_docker_and_gcloud_when_git_fails(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    sample_repo.write_pyproject(PYPROJECT_OK)

    result = runner.run(
        sample_repo.scripts_dir / "deploy-back.sh",
        PROJECT_ID,
        REGION,
        env={"FAKE_GIT_FAIL": "1"},
    )

    assert result.returncode != 0
    assert result.calls == [f"git -C {sample_repo.root} rev-parse --short=7 HEAD"]
    assert not any(call.startswith(("docker", "gcloud")) for call in result.calls)


def test_does_not_query_git_when_version_is_given(
    runner: ScriptRunner, sample_repo: SampleRepo
) -> None:
    sample_repo.write_pyproject(PYPROJECT_OK)

    result = runner.run(sample_repo.scripts_dir / "deploy-back.sh", PROJECT_ID, REGION, "3f2c1ab")

    assert result.returncode == 0
    assert result.calls[0] == (
        f"docker build --platform linux/amd64 --build-arg APP_VERSION=3f2c1ab"
        f" -t {IMAGE}:3f2c1ab {sample_repo.root}/back"
    )
    assert not any(call.startswith("git") for call in result.calls)
