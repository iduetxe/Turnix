"""Tests estructurales de los workflows de GitHub Actions (design D5 de front-deploy-pipeline).

Ejecución desde la raíz del repositorio:

    python3 -m unittest discover -s .github/tests -p 'test_*.py'

Requiere PyYAML. Ojo: PyYAML (YAML 1.1) interpreta la clave ``on:`` como el
booleano ``True``; ``triggers()`` acepta ambas formas.
"""

import re
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS_DIR = ROOT / ".github" / "workflows"

FRONT_CHECKS = "front-checks.yml"
BACK_CHECKS = "back-checks.yml"
CI = "ci.yml"
DEPLOY = "deploy-front.yml"
DEPLOY_BACK = "deploy-back.yml"
ALL_WORKFLOWS = (FRONT_CHECKS, BACK_CHECKS, CI, DEPLOY, DEPLOY_BACK)

DEPLOY_VARS = (
    "GCP_PROJECT_ID",
    "FIREBASE_SITE_ID",
    "GCP_WORKLOAD_IDENTITY_PROVIDER",
    "GCP_DEPLOY_SERVICE_ACCOUNT",
    "BACK_API_URL",
    # Configuración web de Firebase Auth (design D11 de front-auth).
    "FIREBASE_API_KEY",
    "FIREBASE_AUTH_DOMAIN",
)

DEPLOY_BACK_VARS = (
    "GCP_PROJECT_ID",
    "GCP_REGION",
    "GCP_WORKLOAD_IDENTITY_PROVIDER",
    "GCP_BACK_DEPLOY_SERVICE_ACCOUNT",
    "BACK_API_URL",
)

# owner/repo[/path]@<sha de 40 hex>  # vX.Y.Z
PINNED_USES = re.compile(
    r"^\s*(?:-\s+)?uses:\s+[\w.-]+/[\w./-]+@[0-9a-f]{40}\s+#\s*v\d+(?:\.\d+){0,2}\s*$"
)
USES_LINE = re.compile(r"^\s*(?:-\s+)?uses:\s+(\S+)")


def raw(name):
    return (WORKFLOWS_DIR / name).read_text(encoding="utf-8")


def load(name):
    return yaml.safe_load(raw(name))


def triggers(workflow):
    """Devuelve el bloque de disparadores (``on``), que PyYAML carga como clave True."""
    if "on" in workflow:
        return workflow["on"]
    return workflow[True]


def trigger_names(workflow):
    on = triggers(workflow)
    if isinstance(on, str):
        return {on}
    if isinstance(on, list):
        return set(on)
    return set(on)


def steps(job):
    return job.get("steps", []) or []


def step_index(job, predicate):
    for i, step in enumerate(steps(job)):
        if predicate(step):
            return i
    return -1


def run_text(job):
    return "\n".join(str(step.get("run", "")) for step in steps(job))


def permissions_have_id_token(perms):
    if isinstance(perms, dict):
        return perms.get("id-token") == "write"
    return perms == "write-all"


class WorkflowFilesTest(unittest.TestCase):
    def test_all_workflows_exist_and_parse(self):
        for name in ALL_WORKFLOWS:
            with self.subTest(workflow=name):
                self.assertTrue((WORKFLOWS_DIR / name).is_file(), f"falta {name}")
                self.assertIsInstance(load(name), dict)


class CommonRulesTest(unittest.TestCase):
    def workflow_files(self):
        return sorted(WORKFLOWS_DIR.glob("*.y*ml"))

    def test_third_party_actions_pinned_by_full_commit_sha_with_version_comment(self):
        for path in self.workflow_files():
            for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                match = USES_LINE.match(line)
                if not match or match.group(1).startswith("./"):
                    continue
                with self.subTest(file=path.name, line=lineno):
                    self.assertRegex(
                        line,
                        PINNED_USES,
                        f"{path.name}:{lineno} acción sin fijar por SHA con comentario de versión",
                    )

    def test_no_pull_request_target(self):
        for path in self.workflow_files():
            with self.subTest(file=path.name):
                self.assertNotIn("pull_request_target", path.read_text(encoding="utf-8"))
                self.assertNotIn("pull_request_target", trigger_names(yaml.safe_load(path.read_text())))

    def test_no_long_lived_gcp_credentials_or_secrets(self):
        for path in self.workflow_files():
            text = path.read_text(encoding="utf-8")
            with self.subTest(file=path.name):
                self.assertNotIn("credentials_json", text)
                self.assertNotIn("private_key", text)
                self.assertNotRegex(text, r"\bsecrets\.", "los workflows no usan secretos")
                self.assertNotIn("GOOGLE_CREDENTIALS", text)

    def test_top_level_permissions_are_read_only(self):
        for name in ALL_WORKFLOWS:
            with self.subTest(workflow=name):
                self.assertEqual(load(name).get("permissions"), {"contents": "read"})


class FrontChecksTest(unittest.TestCase):
    def setUp(self):
        self.wf = load(FRONT_CHECKS)

    def test_only_reusable(self):
        self.assertEqual(trigger_names(self.wf), {"workflow_call"})

    def test_runs_front_commands_in_order_inside_front(self):
        jobs = self.wf["jobs"]
        self.assertEqual(len(jobs), 1)
        job = next(iter(jobs.values()))
        workdir = job.get("defaults", {}).get("run", {}).get("working-directory")
        self.assertEqual(workdir, "front")
        expected = [
            "corepack enable pnpm",
            "pnpm install --frozen-lockfile",
            "pnpm lint",
            "pnpm typecheck",
            "pnpm test",
            "pnpm build",
            "pnpm exec playwright install --with-deps chromium",
            "pnpm test:e2e",
        ]
        runs = [str(step.get("run", "")).strip() for step in steps(job) if "run" in step]
        positions = []
        for command in expected:
            self.assertIn(command, runs, f"falta el paso '{command}'")
            positions.append(runs.index(command))
        self.assertEqual(positions, sorted(positions), "los pasos no están en el orden esperado")

    def test_uses_node_22(self):
        job = next(iter(self.wf["jobs"].values()))
        idx = step_index(job, lambda s: str(s.get("uses", "")).startswith("actions/setup-node@"))
        self.assertGreaterEqual(idx, 0)
        self.assertEqual(str(steps(job)[idx]["with"]["node-version"]), "22")

    def test_no_id_token_and_no_deploy(self):
        text = raw(FRONT_CHECKS)
        self.assertNotIn("id-token", text)
        self.assertNotIn("deploy.sh", text)
        self.assertNotIn("google-github-actions/auth", text)


class BackChecksTest(unittest.TestCase):
    """Design D13 de back-skeleton: comprobaciones del back reutilizables."""

    def setUp(self):
        self.wf = load(BACK_CHECKS)
        jobs = self.wf["jobs"]
        self.assertEqual(len(jobs), 1)
        self.job = next(iter(jobs.values()))

    def test_only_reusable(self):
        self.assertEqual(trigger_names(self.wf), {"workflow_call"})

    def test_top_level_permissions_read_only_without_id_token(self):
        self.assertEqual(self.wf.get("permissions"), {"contents": "read"})
        self.assertFalse(permissions_have_id_token(self.job.get("permissions")))

    def test_runs_back_commands_in_order_inside_back(self):
        workdir = self.job.get("defaults", {}).get("run", {}).get("working-directory")
        self.assertEqual(workdir, "back")
        expected = [
            "uv sync --frozen",
            "uv run ruff check .",
            "uv run ruff format --check .",
            "uv run mypy src",
            "uv run lint-imports",
            "uv run pytest",
            "uv run python -m turnix_back.openapi_export --check",
        ]
        runs = [str(step.get("run", "")).strip() for step in steps(self.job) if "run" in step]
        positions = []
        for command in expected:
            self.assertIn(command, runs, f"falta el paso '{command}'")
            positions.append(runs.index(command))
        self.assertEqual(positions, sorted(positions), "los pasos no están en el orden esperado")

    def test_architecture_step_between_mypy_and_pytest(self):
        """Design D10 de back-auth-users: import-linter tras mypy y antes de pytest."""
        idx = step_index(self.job, lambda s: str(s.get("run", "")).strip() == "uv run lint-imports")
        self.assertGreaterEqual(idx, 0, "falta el paso 'uv run lint-imports'")
        self.assertEqual(steps(self.job)[idx].get("name"), "Arquitectura (import-linter)")
        mypy_idx = step_index(self.job, lambda s: str(s.get("run", "")).strip() == "uv run mypy src")
        pytest_idx = step_index(self.job, lambda s: str(s.get("run", "")).strip() == "uv run pytest")
        self.assertLess(mypy_idx, idx)
        self.assertLess(idx, pytest_idx)

    def test_starts_versioned_test_database_before_pytest(self):
        """Tarea 4.2 de back-auth-users: db-test del docker-compose.yml de back/ antes de pytest."""
        cmd = "docker compose up -d --wait db-test"
        idx = step_index(self.job, lambda s: str(s.get("run", "")).strip() == cmd)
        self.assertGreaterEqual(idx, 0, f"falta el paso '{cmd}'")
        self.assertNotIn("working-directory", steps(self.job)[idx],
                         "usa el working-directory back/ del job (compose versionado)")
        sync_idx = step_index(self.job, lambda s: str(s.get("run", "")).strip() == "uv sync --frozen")
        pytest_idx = step_index(self.job, lambda s: str(s.get("run", "")).strip() == "uv run pytest")
        self.assertLess(sync_idx, idx)
        self.assertLess(idx, pytest_idx)
        self.assertNotIn("services", self.job, "la BD sale del compose versionado, no de services:")

    def test_checkout_without_persisted_credentials(self):
        idx = step_index(self.job, lambda s: str(s.get("uses", "")).startswith("actions/checkout@"))
        self.assertGreaterEqual(idx, 0, "falta actions/checkout")
        self.assertIs(steps(self.job)[idx]["with"]["persist-credentials"], False)

    def test_uses_setup_uv_with_pinned_uv_version(self):
        idx = step_index(self.job, lambda s: str(s.get("uses", "")).startswith("astral-sh/setup-uv@"))
        self.assertGreaterEqual(idx, 0, "falta astral-sh/setup-uv")
        self.assertRegex(str(steps(self.job)[idx].get("with", {}).get("version", "")),
                         r"^\d+\.\d+\.\d+$", "uv con versión exacta")
        checkout_idx = step_index(
            self.job, lambda s: str(s.get("uses", "")).startswith("actions/checkout@")
        )
        sync_idx = step_index(self.job, lambda s: str(s.get("run", "")).strip() == "uv sync --frozen")
        self.assertLess(checkout_idx, idx)
        self.assertLess(idx, sync_idx)

    def test_no_id_token_and_no_deploy(self):
        text = raw(BACK_CHECKS)
        self.assertNotIn("id-token", text)
        self.assertNotIn("deploy", text)
        self.assertNotIn("google-github-actions/auth", text)
        self.assertNotIn("gcloud", text)


class CiTest(unittest.TestCase):
    def setUp(self):
        self.wf = load(CI)

    def test_only_pull_requests_to_develop_and_main(self):
        self.assertEqual(trigger_names(self.wf), {"pull_request"})
        branches = triggers(self.wf)["pull_request"]["branches"]
        self.assertEqual(sorted(branches), ["develop", "main"])

    def test_jobs_front_back_and_workflows(self):
        jobs = self.wf["jobs"]
        self.assertEqual(set(jobs), {"front", "back", "workflows"})
        self.assertEqual(jobs["front"]["uses"], "./.github/workflows/front-checks.yml")
        self.assertEqual(jobs["back"]["uses"], "./.github/workflows/back-checks.yml")
        self.assertNotIn("permissions", jobs["back"], "el job back hereda contents: read")

    def test_workflows_job_validates_workflows(self):
        job = self.wf["jobs"]["workflows"]
        text = run_text(job)
        env = job.get("env", {})
        self.assertRegex(str(env.get("ACTIONLINT_VERSION", "")), r"^\d+\.\d+\.\d+$",
                         "actionlint con versión fijada")
        self.assertRegex(str(env.get("ACTIONLINT_SHA256", "")), r"^[0-9a-f]{64}$",
                         "checksum del binario de actionlint")
        self.assertIn("rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}/", text)
        self.assertRegex(text, r"\$\{?ACTIONLINT_SHA256\}?[^\n]*\|\s*sha256sum -c")
        self.assertRegex(text, r"(?m)^actionlint\b")
        self.assertRegex(text, r"pip install [^\n]*pyyaml==\d", "PyYAML con versión fijada")
        self.assertIn("python3 -m unittest discover -s .github/tests -p 'test_*.py'", text)
        self.assertIn("bash .github/tests/verify_site_test.sh", text)
        self.assertIn("bash .github/tests/verify_back_test.sh", text)
        self.assertIn("shellcheck .github/scripts/*.sh .github/tests/*.sh", text)

    def test_never_deploys_or_requests_id_token(self):
        text = raw(CI)
        self.assertNotIn("id-token", text)
        self.assertNotIn("deploy.sh", text)
        self.assertNotIn("firebase", text)
        self.assertNotIn("google-github-actions/auth", text)
        self.assertNotIn("environment", text)


class DeployFrontTest(unittest.TestCase):
    def setUp(self):
        self.wf = load(DEPLOY)
        self.jobs = self.wf["jobs"]
        self.deploy = self.jobs["deploy"]

    def test_only_push_to_main_and_manual_dispatch(self):
        self.assertEqual(trigger_names(self.wf), {"push", "workflow_dispatch"})
        push = triggers(self.wf)["push"]
        self.assertEqual(push["branches"], ["main"])
        self.assertNotIn("paths", push)
        self.assertNotIn("tags", push)

    def test_checks_gate_deploy(self):
        self.assertEqual(set(self.jobs), {"checks", "deploy"})
        self.assertEqual(self.jobs["checks"]["uses"], "./.github/workflows/front-checks.yml")
        needs = self.deploy["needs"]
        self.assertIn("checks", [needs] if isinstance(needs, str) else needs)
        self.assertNotIn("if", self.deploy, "el despliegue no debe saltarse la puerta con if")

    def test_environment_dev(self):
        env = self.deploy["environment"]
        name = env["name"] if isinstance(env, dict) else env
        self.assertEqual(name, "dev")

    def test_id_token_write_only_in_deploy_job(self):
        self.assertEqual(self.deploy["permissions"], {"contents": "read", "id-token": "write"})
        self.assertFalse(permissions_have_id_token(self.wf.get("permissions")))
        for name, job in self.jobs.items():
            if name != "deploy":
                with self.subTest(job=name):
                    self.assertFalse(permissions_have_id_token(job.get("permissions")))

    def test_concurrency_serialized_without_cancel(self):
        concurrency = self.wf["concurrency"]
        self.assertEqual(concurrency["group"], "deploy-front-dev")
        self.assertIs(concurrency["cancel-in-progress"], False)

    def test_environment_identifiers_come_from_vars(self):
        env = self.deploy.get("env", {})
        for var in DEPLOY_VARS:
            with self.subTest(var=var):
                self.assertEqual(env.get(var), "${{ vars.%s }}" % var)

    def test_validates_all_vars_before_authenticating(self):
        validate_idx = step_index(
            self.deploy, lambda s: all(v in str(s.get("run", "")) for v in DEPLOY_VARS)
        )
        auth_idx = step_index(
            self.deploy,
            lambda s: str(s.get("uses", "")).startswith("google-github-actions/auth@"),
        )
        self.assertGreaterEqual(validate_idx, 0, "falta el paso que valida las variables")
        self.assertGreaterEqual(auth_idx, 0, "falta google-github-actions/auth")
        self.assertLess(validate_idx, auth_idx)
        self.assertIn("exit 1", steps(self.deploy)[validate_idx]["run"])

    def test_authenticates_with_workload_identity_federation(self):
        auth = next(
            s for s in steps(self.deploy)
            if str(s.get("uses", "")).startswith("google-github-actions/auth@")
        )
        self.assertEqual(
            auth["with"],
            {
                "workload_identity_provider": "${{ vars.GCP_WORKLOAD_IDENTITY_PROVIDER }}",
                "service_account": "${{ vars.GCP_DEPLOY_SERVICE_ACCOUNT }}",
            },
        )

    def test_installs_dependencies_and_pinned_firebase_tools(self):
        text = run_text(self.deploy)
        self.assertIn("pnpm install --frozen-lockfile", text)
        self.assertRegex(text, r"npm install -g firebase-tools@\d+\.\d+\.\d+\b")

    def test_publishes_with_front_deploy_script_then_verifies(self):
        deploy_idx = step_index(
            self.deploy,
            lambda s: 'front/scripts/deploy.sh "$GCP_PROJECT_ID" "$FIREBASE_SITE_ID" dev'
            in str(s.get("run", "")),
        )
        auth_idx = step_index(
            self.deploy,
            lambda s: str(s.get("uses", "")).startswith("google-github-actions/auth@"),
        )
        verify_idx = step_index(
            self.deploy,
            lambda s: 'bash .github/scripts/verify-site.sh "https://${FIREBASE_SITE_ID}.web.app"'
            in str(s.get("run", "")),
        )
        self.assertGreaterEqual(deploy_idx, 0, "falta la publicación con front/scripts/deploy.sh")
        self.assertGreaterEqual(verify_idx, 0, "falta la verificación con verify-site.sh")
        self.assertLess(auth_idx, deploy_idx)
        self.assertLess(deploy_idx, verify_idx)

    def test_publish_step_passes_back_api_url_as_vite_api_base_url(self):
        """Design D13 de back-skeleton: la URL del API llega al build del front."""
        idx = step_index(
            self.deploy,
            lambda s: 'front/scripts/deploy.sh "$GCP_PROJECT_ID" "$FIREBASE_SITE_ID" dev'
            in str(s.get("run", "")),
        )
        self.assertGreaterEqual(idx, 0, "falta la publicación con front/scripts/deploy.sh")
        self.assertEqual(
            steps(self.deploy)[idx].get("env", {}).get("VITE_API_BASE_URL"),
            "${{ vars.BACK_API_URL }}",
        )

    def test_validates_firebase_auth_vars_before_authenticating(self):
        """Design D11 de front-auth: sin FIREBASE_API_KEY o FIREBASE_AUTH_DOMAIN el
        job falla antes de autenticarse."""
        auth_idx = step_index(
            self.deploy,
            lambda s: str(s.get("uses", "")).startswith("google-github-actions/auth@"),
        )
        for var in ("FIREBASE_API_KEY", "FIREBASE_AUTH_DOMAIN"):
            with self.subTest(var=var):
                self.assertEqual(self.deploy.get("env", {}).get(var), "${{ vars.%s }}" % var)
                validate_idx = step_index(
                    self.deploy,
                    lambda s, v=var: "exit 1" in str(s.get("run", ""))
                    and re.search(r"\b%s\b" % v, str(s.get("run", ""))),
                )
                self.assertGreaterEqual(validate_idx, 0, "falta validar %s" % var)
                self.assertLess(validate_idx, auth_idx)

    def test_publish_step_passes_firebase_auth_config(self):
        """Design D11 de front-auth: la configuración web de Firebase llega al build."""
        idx = step_index(
            self.deploy,
            lambda s: 'front/scripts/deploy.sh "$GCP_PROJECT_ID" "$FIREBASE_SITE_ID" dev'
            in str(s.get("run", "")),
        )
        self.assertGreaterEqual(idx, 0, "falta la publicación con front/scripts/deploy.sh")
        env = steps(self.deploy)[idx].get("env", {})
        expected = {
            "VITE_FIREBASE_API_KEY": "${{ vars.FIREBASE_API_KEY }}",
            "VITE_FIREBASE_AUTH_DOMAIN": "${{ vars.FIREBASE_AUTH_DOMAIN }}",
            "VITE_FIREBASE_PROJECT_ID": "${{ vars.GCP_PROJECT_ID }}",
        }
        for name, value in expected.items():
            with self.subTest(var=name):
                self.assertEqual(env.get(name), value)

    def test_no_hardcoded_environment_identifiers(self):
        text = raw(DEPLOY)
        self.assertNotRegex(text, r"projects/\d+/locations", "proveedor WIF codificado")
        self.assertNotRegex(text, r"[\w-]+@[\w-]+\.iam\.gserviceaccount\.com", "SA codificada")
        self.assertNotRegex(text, r"turnix-[\w-]+", "identificador de entorno codificado")


class DeployBackTest(unittest.TestCase):
    """Design D1, D2, D5, D6 y D8 de back-deploy-pipeline (scripts en back/scripts/)."""

    def setUp(self):
        self.wf = load(DEPLOY_BACK)
        self.jobs = self.wf["jobs"]
        self.deploy = self.jobs["deploy"]

    def index_of_uses(self, prefix):
        return step_index(self.deploy, lambda s: str(s.get("uses", "")).startswith(prefix))

    def index_of_run(self, fragment):
        return step_index(self.deploy, lambda s: fragment in str(s.get("run", "")))

    def test_only_push_to_main_and_manual_dispatch(self):
        self.assertEqual(trigger_names(self.wf), {"push", "workflow_dispatch"})
        push = triggers(self.wf)["push"]
        self.assertEqual(push["branches"], ["main"])
        self.assertNotIn("paths", push)
        self.assertNotIn("tags", push)

    def test_back_checks_gate_deploy(self):
        self.assertEqual(set(self.jobs), {"checks", "deploy"})
        self.assertEqual(self.jobs["checks"]["uses"], "./.github/workflows/back-checks.yml")
        needs = self.deploy["needs"]
        self.assertIn("checks", [needs] if isinstance(needs, str) else needs)
        self.assertNotIn("if", self.deploy, "el despliegue no debe saltarse la puerta con if")

    def test_independent_from_front(self):
        text = raw(DEPLOY_BACK)
        self.assertNotIn("deploy-front", text)
        self.assertNotIn("front-checks", text)
        self.assertNotIn("workflow_run", text)

    def test_environment_dev_with_back_url(self):
        env = self.deploy["environment"]
        self.assertIsInstance(env, dict)
        self.assertEqual(env["name"], "dev")
        self.assertEqual(env.get("url"), "${{ vars.BACK_API_URL }}")

    def test_id_token_write_only_in_deploy_job(self):
        self.assertEqual(self.deploy["permissions"], {"contents": "read", "id-token": "write"})
        self.assertFalse(permissions_have_id_token(self.wf.get("permissions")))
        for name, job in self.jobs.items():
            if name != "deploy":
                with self.subTest(job=name):
                    self.assertFalse(permissions_have_id_token(job.get("permissions")))

    def test_timeout(self):
        self.assertEqual(self.deploy.get("timeout-minutes"), 20)

    def test_concurrency_serialized_without_cancel_and_own_group(self):
        concurrency = self.wf["concurrency"]
        self.assertEqual(concurrency["group"], "deploy-back-dev")
        self.assertIs(concurrency["cancel-in-progress"], False)
        self.assertNotEqual(concurrency["group"], load(DEPLOY)["concurrency"]["group"])

    def test_environment_identifiers_come_from_vars(self):
        env = self.deploy.get("env", {})
        for var in DEPLOY_BACK_VARS:
            with self.subTest(var=var):
                self.assertEqual(env.get(var), "${{ vars.%s }}" % var)

    def test_validates_all_vars_before_authenticating(self):
        validate_idx = step_index(
            self.deploy, lambda s: all(v in str(s.get("run", "")) for v in DEPLOY_BACK_VARS)
        )
        auth_idx = self.index_of_uses("google-github-actions/auth@")
        self.assertGreaterEqual(validate_idx, 0, "falta el paso que valida las variables")
        self.assertGreaterEqual(auth_idx, 0, "falta google-github-actions/auth")
        self.assertLess(validate_idx, auth_idx)
        self.assertIn("exit 1", steps(self.deploy)[validate_idx]["run"])

    def test_checkout_without_persisted_credentials(self):
        idx = self.index_of_uses("actions/checkout@")
        self.assertGreaterEqual(idx, 0, "falta actions/checkout")
        self.assertIs(steps(self.deploy)[idx]["with"]["persist-credentials"], False)

    def test_authenticates_with_back_deploy_service_account(self):
        auth = steps(self.deploy)[self.index_of_uses("google-github-actions/auth@")]
        self.assertEqual(
            auth["with"],
            {
                "workload_identity_provider": "${{ vars.GCP_WORKLOAD_IDENTITY_PROVIDER }}",
                "service_account": "${{ vars.GCP_BACK_DEPLOY_SERVICE_ACCOUNT }}",
            },
        )
        self.assertNotIn("GCP_DEPLOY_SERVICE_ACCOUNT", raw(DEPLOY_BACK),
                         "nunca la SA de despliegue del front")

    def test_computes_version_once_and_exports_it(self):
        idx = self.index_of_run("back/scripts/back-version.sh")
        self.assertGreaterEqual(idx, 0, "falta el cálculo de la versión con back-version.sh")
        run = str(steps(self.deploy)[idx]["run"])
        self.assertIn("BACK_VERSION", run)
        self.assertIn("$GITHUB_ENV", run)
        self.assertEqual(run_text(self.deploy).count("back/scripts/back-version.sh"), 1)

    def test_publish_scripts_live_in_back(self):
        """Design D8: los scripts de publicación del back viven en back/scripts/."""
        self.assertNotIn("arch/scripts/", raw(DEPLOY_BACK))

    def test_setup_gcloud_and_docker_helper_before_publishing(self):
        auth_idx = self.index_of_uses("google-github-actions/auth@")
        setup_idx = self.index_of_uses("google-github-actions/setup-gcloud@")
        docker_idx = self.index_of_run(
            'gcloud auth configure-docker "${GCP_REGION}-docker.pkg.dev" --quiet'
        )
        publish_idx = self.index_of_run("back/scripts/deploy-back.sh")
        self.assertGreaterEqual(setup_idx, 0, "falta google-github-actions/setup-gcloud")
        self.assertGreaterEqual(docker_idx, 0, "falta gcloud auth configure-docker de la región")
        self.assertLess(auth_idx, setup_idx)
        self.assertLess(setup_idx, docker_idx)
        self.assertLess(docker_idx, publish_idx)

    def test_version_then_publish_then_verify_with_same_version(self):
        version_idx = self.index_of_run("back/scripts/back-version.sh")
        auth_idx = self.index_of_uses("google-github-actions/auth@")
        publish_idx = self.index_of_run(
            'back/scripts/deploy-back.sh "$GCP_PROJECT_ID" "$GCP_REGION" "$BACK_VERSION"'
        )
        verify_idx = self.index_of_run(
            'bash .github/scripts/verify-back.sh "$BACK_API_URL" "$BACK_VERSION"'
        )
        self.assertGreaterEqual(version_idx, 0, "falta back-version.sh")
        self.assertGreaterEqual(publish_idx, 0, "falta deploy-back.sh con la versión calculada")
        self.assertGreaterEqual(verify_idx, 0, "falta verify-back.sh con la versión calculada")
        self.assertLess(version_idx, publish_idx)
        self.assertLess(auth_idx, publish_idx)
        self.assertLess(publish_idx, verify_idx)

    def test_no_hardcoded_environment_identifiers(self):
        text = raw(DEPLOY_BACK)
        self.assertNotRegex(text, r"projects/\d+/locations", "proveedor WIF codificado")
        self.assertNotRegex(text, r"[\w-]+@[\w-]+\.iam\.gserviceaccount\.com", "SA codificada")
        self.assertNotRegex(text, r"turnix-[\w-]+", "identificador de entorno codificado")
        self.assertNotRegex(text, r"europe-[a-z]+\d", "región codificada")
        self.assertNotRegex(text, r"https://[\w.-]+\.run\.app", "URL del back codificada")

    def test_front_deploy_workflow_untouched_by_back(self):
        text = raw(DEPLOY)
        self.assertNotIn("deploy-back", text)
        self.assertNotIn("GCP_BACK_DEPLOY_SERVICE_ACCOUNT", text)


if __name__ == "__main__":
    unittest.main()
