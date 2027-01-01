# AGENTS.md — arch/

Lee primero el [`AGENTS.md` de la raíz](../AGENTS.md). Este fichero define cómo se escribe la infraestructura y sus guardrails propios. Solo modificas ficheros dentro de `arch/` y, como extensión explícita (CI/CD es infraestructura), de [`.github/`](../.github/): workflows, sus scripts y sus tests (ADR [0001](../docs/adr/0001-ci-cd-github-actions-wif.md)).

## Propósito

Infraestructura como código (Terraform) para desplegar Turnix en Google Cloud según [`docs/architecture.md`](../docs/architecture.md):

Cloud Run (`back`, `solver`) · Cloud SQL PostgreSQL · Cloud Tasks · Firebase Hosting · Firebase Auth / Identity Platform · Secret Manager · Artifact Registry · VPC / conectividad privada · IAM · Logging/Monitoring.

Y el CI/CD con **GitHub Actions** autenticado en Google Cloud con **Workload Identity Federation** (sin claves): comprobaciones del front y del back en cada PR y despliegues independientes del front y del back desde `main` (spec `continuous-delivery`). El back se publica en Cloud Run con un script de `arch/` (spec `api-deployment`), a mano o desde su pipeline.

## Stack

- **Terraform ≥ 1.9**, providers `hashicorp/google` y `google-beta` con versiones fijadas.
- Estado remoto en **GCS** por entorno, con versionado del bucket y bloqueo.
- Calidad: `terraform fmt`, `terraform validate`, **tflint** (con ruleset de Google), **checkov** o **trivy config** para seguridad.

## Estructura

```
arch/
├── modules/                  ← módulos reutilizables, sin valores de entorno
│   ├── network/              ← VPC, subred, acceso privado a servicios
│   ├── database/             ← Cloud SQL PostgreSQL, usuarios, backups
│   ├── run-service/          ← Cloud Run service genérico (usado por back y solver)
│   ├── run-job/              ← Cloud Run job genérico con SA existente (job de administración del back)
│   ├── tasks-queue/          ← cola de Cloud Tasks
│   ├── hosting/              ← Firebase Hosting site
│   ├── ci-identity/          ← Workload Identity Federation de GitHub + SA de despliegue del front y del back
│   ├── identity/             ← Firebase Auth / Identity Platform
│   ├── secrets/              ← definición de secretos (sin valores)
│   ├── registry/             ← Artifact Registry
│   └── monitoring/           ← alertas y dashboards
├── envs/
│   ├── dev/                  ← main.tf, variables.tf, terraform.tfvars, backend.tf
│   └── prod/
├── scripts/
│   ├── create-release.sh     ← releases GitFlow: rama release/X.Y.Z + PRs a main y develop; tag tras el merge
│   ├── dev-local.sh          ← arranque local: Postgres (Docker), migraciones, emulador de Auth, superadmin, back y front
│   └── tests/
│       ├── create_release_test.sh ← test con remoto bare local y gh/uv falsos
│       └── dev_local_test.sh ← test con docker, uv, pnpm, firebase, curl y ss falsos
└── bootstrap/                ← bucket de estado y APIs base (se aplica una sola vez, a mano)

Los scripts de publicación del back (`back-version.sh` y `deploy-back.sh`) viven en
../back/scripts/ y son del agente de back/ (design D8 de back-deploy-pipeline), como
front/scripts/deploy.sh en el front. arch/ y .github/ solo los invocan.

.github/                      ← CI/CD (responsabilidad de arch/)
├── workflows/
│   ├── front-checks.yml      ← comprobaciones del front (workflow_call): única definición
│   ├── back-checks.yml       ← comprobaciones del back (workflow_call): ruff, mypy, lint-imports (arquitectura), db-test del docker-compose.yml de back/ y pytest, contrato OpenAPI; puerta de deploy-back.yml
│   ├── ci.yml                ← PRs contra develop y main: jobs front, back y workflows; nunca despliega
│   ├── deploy-front.yml      ← push a main + workflow_dispatch: checks → deploy en dev (BACK_API_URL → VITE_API_BASE_URL)
│   └── deploy-back.yml       ← push a main + workflow_dispatch: back-checks → back/scripts/back-version.sh → back/scripts/deploy-back.sh → verify-back.sh
├── scripts/
│   ├── verify-site.sh        ← verificación tras publicar (200 + <title> con Turnix)
│   └── verify-back.sh        ← verificación del back tras publicar (/health 200 + versión de /api/v1/ping)
└── tests/
    ├── test_workflows.py     ← test estructural de los workflows (unittest + PyYAML)
    ├── verify_site_test.sh   ← test de verify-site.sh con un curl falso
    └── verify_back_test.sh   ← test de verify-back.sh con un curl falso
```

## Convenciones

- Nombres de recursos: `turnix-<entorno>-<componente>` (p. ej. `turnix-prod-solver`).
- Etiquetas obligatorias en todo recurso que las admita: `app=turnix`, `env`, `component`, `managed-by=terraform`.
- Región por defecto `europe-southwest1` como variable; datos siempre en la UE.
- Cada módulo con `variables.tf` (con `description` y `type`), `outputs.tf` y `README.md`.
- Sin valores codificados dentro de los módulos; todo lo específico de entorno vive en `envs/<entorno>`.

## Requisitos de seguridad (no negociables)

- **Una service account por componente** con permisos mínimos:
  - `back`: cliente y usuario IAM de Cloud SQL (`roles/cloudsql.client` y `roles/cloudsql.instanceUser`: se conecta con el Cloud SQL Python Connector y autenticación IAM, **sin ninguna contraseña ni secreto de BD**), administración de usuarios de Firebase Auth (`roles/firebaseauth.admin`: crear cuentas y enlaces de contraseña), acceso a sus propios secretos, crear tareas en la cola y `iam.serviceAccountUser` sobre la SA de invocación de Cloud Tasks. Su job de administración (`turnix-<entorno>-back-admin`) usa la misma SA y no tiene bindings de invocación.
  - SA de invocación de Cloud Tasks: `run.invoker` **solo** sobre el `solver`.
  - `solver`: sin acceso a Cloud SQL ni a secretos de BD; solo emite tokens OIDC propios para los callbacks (que el `back` verifica en la aplicación).
- `solver`: ingress interno / sin acceso público (`allUsers` prohibido).
- `back`: público (el front lo llama), pero la autenticación la hace la aplicación.
- Cloud SQL **sin IP pública**, con backups automáticos y PITR en `prod`, `deletion_protection = true` en `prod`.
- Secret Manager: Terraform crea los secretos y sus permisos, **nunca sus valores**. Los valores se cargan fuera de Terraform.
- Nada de roles primitivos (`owner`, `editor`) asignados a service accounts.
- Ningún secreto en `.tfvars`, outputs ni variables por defecto; outputs sensibles marcados `sensitive = true`.

## Comandos

Todos se ejecutan desde `arch/`.

```bash
# Bootstrap (estado local; el apply lo hace solo el humano, una vez)
terraform -chdir=bootstrap init
terraform -chdir=bootstrap plan -out=tfplan   # requiere credenciales y terraform.tfvars

# envs/dev con backend remoto (requiere credenciales, backend.hcl y terraform.tfvars)
terraform -chdir=envs/dev init -backend-config=backend.hcl
terraform -chdir=envs/dev plan -out=tfplan    # permitido; revisar el plan antes de pedir el apply

# Verificación sin credenciales, en cada raíz/módulo (bootstrap, modules/hosting, modules/ci-identity,
# modules/registry, modules/run-service, modules/run-job, modules/network, modules/database,
# modules/identity, envs/dev)
terraform fmt -check -recursive
terraform -chdir=bootstrap init -backend=false
terraform -chdir=bootstrap validate
terraform -chdir=bootstrap test
terraform -chdir=modules/hosting init -backend=false
terraform -chdir=modules/hosting validate
terraform -chdir=modules/hosting test
terraform -chdir=modules/ci-identity init -backend=false
terraform -chdir=modules/ci-identity validate
terraform -chdir=modules/ci-identity test
terraform -chdir=modules/registry init -backend=false
terraform -chdir=modules/registry validate
terraform -chdir=modules/registry test
terraform -chdir=modules/run-service init -backend=false
terraform -chdir=modules/run-service validate
terraform -chdir=modules/run-service test
terraform -chdir=modules/run-job init -backend=false
terraform -chdir=modules/run-job validate
terraform -chdir=modules/run-job test
terraform -chdir=modules/network init -backend=false
terraform -chdir=modules/network validate
terraform -chdir=modules/network test
terraform -chdir=modules/database init -backend=false
terraform -chdir=modules/database validate
terraform -chdir=modules/database test
terraform -chdir=modules/identity init -backend=false
terraform -chdir=modules/identity validate
terraform -chdir=modules/identity test
terraform -chdir=envs/dev init -backend=false
terraform -chdir=envs/dev validate
terraform -chdir=envs/dev test

# Lint y seguridad
# --config con ruta absoluta: con --recursive, tflint busca .tflint.hcl en cada
# directorio y, sin él, no carga el ruleset google en los subdirectorios.
tflint --init && tflint --recursive --config "$(pwd)/.tflint.hcl"
checkov -d .                  # o: trivy config .
shellcheck envs/dev/tests/*.sh scripts/*.sh scripts/tests/*.sh
bash envs/dev/tests/import_test.sh   # import de Firebase y entradas internas de los módulos (ci_identity, back, network, database, identity, back_admin) en el plan
bash scripts/tests/create_release_test.sh   # create-release.sh con remoto bare local y gh/uv falsos
bash scripts/tests/dev_local_test.sh        # dev-local.sh con docker, uv, pnpm, firebase, curl y ss falsos

# Publicación del back en dev (requiere credenciales y aprobación del humano; ver README.md §4.1)
gcloud auth configure-docker europe-southwest1-docker.pkg.dev
bash ../back/scripts/deploy-back.sh <project_id> europe-southwest1 [version]   # version por defecto: back/scripts/back-version.sh
# Tests de los scripts de publicación del back (pytest con git, docker y gcloud falsos; son del agente de back/)
(cd ../back && uv run pytest tests/unit/scripts)

# Arranque local de todo Turnix (sin recursos reales; ver README.md §11 y docs/guides/local-dev.md)
bash scripts/dev-local.sh [--reset]

# Releases (siempre mediante la skill create-release; ver README.md §10). Push y PRs reales:
# solo con confirmación del humano. Nunca merge ni push --force.
bash scripts/create-release.sh <X.Y.Z> <nº-issue> <fichero-changelog>   # rama release + PRs a main y develop
bash scripts/create-release.sh tag <X.Y.Z>                              # tras el merge en main: tag + GitHub Release
```

Workflows de CI/CD (desde la **raíz del repositorio**; `actionlint` es un binario de una release fijada, instalado fuera del repo, y el test estructural requiere PyYAML):

```bash
actionlint                                                  # sintaxis, expresiones y shellcheck de los run
python3 -m unittest discover -s .github/tests -p 'test_*.py'
bash .github/tests/verify_site_test.sh
bash .github/tests/verify_back_test.sh
shellcheck .github/scripts/*.sh .github/tests/*.sh
```

## Definición de terminado

- `fmt`, `validate`, `tflint` y el escáner de seguridad en verde.
- `terraform plan` de `dev` generado y resumido en el informe (recursos creados / modificados / destruidos).
- README de cada módulo nuevo o modificado actualizado.

## Guardrails

- **Prohibido** ejecutar `terraform apply`, `destroy`, `import`, `state rm/mv` o cualquier comando `gcloud` que modifique recursos sin aprobación explícita del humano en esa misma conversación.
- Cualquier plan que **destruya o reemplace** Cloud SQL, buckets de estado o secretos se detiene y se reporta, aunque sea en `dev`.
- No crear recursos fuera de los descritos en `docs/architecture.md`; si hace falta uno nuevo, se para y se propone (cambio de OpenSpec + ADR).
- No subir `.terraform/`, `*.tfstate`, `tfplan` ni credenciales (asegurar `.gitignore`).
- No modificar código de `back/`, `solver/` ni `front/` (Dockerfiles incluidos): si el despliegue necesita algo de ellos, se reporta.

### Guardrails de CI/CD (`.github/`)

- **Prohibido `pull_request_target`**: ejecuta código de la PR (incluidos forks) con permisos y secretos del repositorio base.
- **Prohibidas las claves o secretos de GCP en workflows** (entrada de credenciales JSON de `google-github-actions/auth`, claves de service account, `secrets.*` con credenciales de Google): la autenticación es solo por Workload Identity Federation (`google-github-actions/auth` con `workload_identity_provider` y `service_account`). Los identificadores se leen de `vars.*` del entorno de GitHub, no se codifican.
- **`id-token: write` solo en jobs de despliegue que se ejecutan desde `main`** (hoy, `deploy` de `deploy-front.yml` y de `deploy-back.yml`), nunca a nivel de workflow ni en `ci.yml`. Aun así, la federación (`modules/ci-identity`) solo acepta el repositorio por id numérico y `refs/heads/main`.
- **Acciones de terceros fijadas por SHA de commit completo** con comentario de versión (`uses: owner/action@<sha> # vX.Y.Z`); herramientas descargadas con versión exacta (y checksum cuando se descarga un binario).
- Los despliegues de un mismo componente a un mismo entorno se serializan (`concurrency` sin `cancel-in-progress`, un grupo por componente: `deploy-front-dev`, `deploy-back-dev`).
- Cada pipeline de despliegue usa su propia SA (`GCP_DEPLOY_SERVICE_ACCOUNT` para el front, `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` para el back); la del back solo tiene roles de recurso.
- No se ejecuta Terraform desde CI ni se cambian por API la configuración de GitHub (entornos, variables, protección de ramas): lo hace el humano.
