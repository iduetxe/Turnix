# Tasks

> Orden: raíz (grupo 0) y `docs` (grupo 1: ADR y arquitectura) primero → `arch` (grupos 2–7; 2, 3 y 5 pueden ir en paralelo; 4 depende de 3; 6 depende de 5; 7 cierra `arch`) → `docs` (grupo 8, depende de 2–7). `front/` no cambia. No hay cambios en `docs/contracts/`.
> Ninguna tarea ejecuta `terraform apply`/`destroy`, `gcloud` que modifique recursos ni cambios en la configuración de GitHub (entornos, variables, protección de ramas); como máximo `validate` y `plan`.
> Ciclo TDD en cada unidad: escribir test → ejecutar y ver **RED** → implementar → ejecutar y ver **GREEN**.
> El agente de `arch/` trabaja en `arch/` y, por este cambio (design D7), también en `.github/`.

## 0. raíz — Responsabilidades (orquestador)

- [ ] 0.1 Actualizar `AGENTS.md` raíz: en §2 (estructura y tabla de responsabilidades) indicar que `arch/` es responsable también de `.github/` (workflows de CI/CD, sus scripts y tests), y en §2.2 añadir la fila *CI/CD — GitHub Actions + Workload Identity Federation*. Verificación: `grep -n ".github" AGENTS.md` muestra ambas menciones y los enlaces relativos resuelven.

## 1. docs — Decisión y arquitectura

- [ ] 1.1 Crear `docs/adr/0001-ci-cd-github-actions-wif.md` (Contexto, Decisión, Alternativas consideradas —clave JSON en secrets, Cloud Build—, Consecuencias, Estado: aceptado) según design D1, D4 y D7. Verificación: el ADR tiene las cinco secciones de `docs/AGENTS.md` y sus enlaces relativos resuelven.
- [ ] 1.2 Actualizar `docs/architecture.md`: fila *CI/CD* en el mapa de servicios (§2), apartado de despliegue continuo (PR → checks; `main` → checks → despliegue en `dev`, con diagrama Mermaid) y en §4 la identidad de despliegue sin claves restringida al repo y a `main`; enlazar el ADR 0001. Verificación: enlaces relativos resuelven, el diagrama Mermaid es sintácticamente válido y no aparece ningún ID real de proyecto.

## 2. arch — APIs del bootstrap (`arch/bootstrap/`) — spec `continuous-delivery` (identidad sin claves)

- [ ] 2.1 Ampliar `arch/bootstrap/tests/apis.tftest.hcl` para exigir además `iam.googleapis.com`, `iamcredentials.googleapis.com` y `sts.googleapis.com` con `disable_on_destroy = false` → RED con `terraform -chdir=arch/bootstrap test` → añadirlas a `base_apis` en `main.tf` y actualizar `arch/bootstrap/README.md` (re-aplicar es idempotente) → GREEN con el mismo comando.

## 3. arch — Módulo `ci-identity` (`arch/modules/ci-identity/`) — spec `continuous-delivery`

- [ ] 3.1 Test `arch/modules/ci-identity/tests/identity.tftest.hcl` (mock `google`, `command = plan`) con `project_id = "turnix-dev-example"`, `environment = "dev"`, `github_repository_id = "123456789"`: pool `turnix-dev-github`, proveedor `github` con issuer `https://token.actions.githubusercontent.com`, `attribute_condition` que exige `repository_id == "123456789"` y `ref == "refs/heads/main"`, service account `turnix-dev-front-deploy` y binding `roles/iam.workloadIdentityUser` para el `principalSet` del `repository_id`. RED con `terraform -chdir=arch/modules/ci-identity init -backend=false && terraform -chdir=arch/modules/ci-identity test` → implementar `versions.tf`, `variables.tf` (con `description` y `type`), `main.tf` y `outputs.tf` (`workload_identity_provider`, `service_account_email`) → GREEN.
- [ ] 3.2 Test `arch/modules/ci-identity/tests/roles.tftest.hcl`: la SA recibe exactamente `roles/firebasehosting.admin` y `roles/serviceusage.serviceUsageConsumer` y ningún `roles/owner|editor|viewer`. RED → implementar `google_project_iam_member` → GREEN con `terraform -chdir=arch/modules/ci-identity test`.
- [ ] 3.3 Test `arch/modules/ci-identity/tests/variables.tftest.hcl` con `expect_failures` para `github_repository_id = "iduetxe/Turnix"` (no numérico), `environment` fuera de `dev|prod` y `allowed_ref` que no empiece por `refs/heads/`. RED → `validation` → GREEN con `terraform -chdir=arch/modules/ci-identity test`.
- [ ] 3.4 `arch/modules/ci-identity/README.md` (propósito, entradas, salidas, ejemplo con valores ficticios, aviso de *soft delete* de 30 días del pool). Verificación: `terraform -chdir=arch/modules/ci-identity validate` en verde y el README enumera todas las variables y salidas.

## 4. arch — Entorno `dev` (`arch/envs/dev/`) — spec `continuous-delivery` (depende de 3)

- [ ] 4.1 Ampliar `arch/envs/dev/tests/dev.tftest.hcl` (mocks): `module.ci_identity` se instancia con `environment = "dev"`, `github_repository_id` de la variable y `allowed_ref = "refs/heads/main"`, y existen las salidas `workload_identity_provider` y `deploy_service_account_email`; plan sin destrucciones del hosting. RED con `terraform -chdir=arch/envs/dev init -backend=false && terraform -chdir=arch/envs/dev test` → implementar `main.tf`, `variables.tf` (`github_repository_id` obligatoria), `outputs.tf`, `terraform.tfvars.example` (valor ficticio) y actualizar `.terraform.lock.hcl` si cambia → GREEN. Actualizar `arch/envs/dev/README.md` (salidas → variables del entorno `dev` de GitHub).
- [ ] 4.2 (Solo si el humano facilita credenciales de `dev`) `terraform plan` de `arch/envs/dev` y resumen. Verificación: solo altas (pool, proveedor, SA, bindings), sin cambios ni destrucciones en el hosting.

## 5. arch — Verificación tras publicar (`.github/scripts/`) — spec `continuous-delivery`

- [ ] 5.1 Test `.github/tests/verify_site_test.sh` (ejecuta `.github/scripts/verify-site.sh` con un `curl` falso en un `PATH` controlado): (a) sin argumentos → código ≠ 0 y uso; (b) raíz y ruta profunda 200 con `<title>Turnix</title>` → código 0; (c) raíz 404 → código ≠ 0 y mensaje con URL y código; (d) 200 sin `Turnix` en el título → código ≠ 0. RED con `bash .github/tests/verify_site_test.sh` → implementar `verify-site.sh <url_base>` con reintentos acotados (design D3) → GREEN y `shellcheck .github/scripts/*.sh .github/tests/*.sh` limpio.

## 6. arch — Workflows (`.github/workflows/`) — spec `continuous-delivery` (depende de 5)

- [ ] 6.1 Test estructural `.github/tests/test_workflows.py` (`python3 -m unittest discover -s .github/tests -p 'test_*.py'`, PyYAML) con todas las reglas de design D5. RED (no existen los workflows) → implementar `front-checks.yml` (`workflow_call`: install `--frozen-lockfile`, lint, typecheck, test, build, Chromium `--with-deps`, `test:e2e`, en `front/`), `ci.yml` (`pull_request` a `develop` y `main`; jobs `front` y `workflows` con `actionlint`, el test estructural y `verify_site_test.sh`) y `deploy-front.yml` (`push` a `main` + `workflow_dispatch`; `checks` → `deploy` con `environment: dev`, `id-token: write`, comprobación de las cuatro `vars.*`, `google-github-actions/auth`, `firebase-tools` fijado, `front/scripts/deploy.sh "$GCP_PROJECT_ID" "$FIREBASE_SITE_ID" dev`, `verify-site.sh`; `concurrency` `deploy-front-dev` sin cancelación), con acciones fijadas por SHA (design D6) → GREEN.
- [ ] 6.2 Lint: instalar `actionlint` (binario de una release fijada, fuera del repo) y ejecutar `actionlint` en la raíz. Verificación: sin hallazgos (incluye shellcheck de los bloques `run`); versión usada anotada en el informe.
- [ ] 6.3 Comprobación en local de que los comandos que ejecuta `front-checks.yml` pasan sobre el front actual: `cd front && pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e`. Verificación: todos en verde (sin modificar `front/`; si algo falla, detenerse y reportarlo).

## 7. arch — Guardrails y verificación de calidad (integración de 2–6)

- [ ] 7.1 Actualizar `arch/AGENTS.md` (estructura con `modules/ci-identity/` y `.github/`; comandos de verificación de workflows; guardrails: prohibido `pull_request_target`, claves o secretos de GCP en workflows, `id-token: write` fuera de jobs de despliegue de `main`, acciones sin fijar por SHA) y `arch/README.md` (paso de re-aplicar el bootstrap, aplicar `envs/dev`, copiar salidas a GitHub). Verificación: enlaces relativos resuelven y los comandos citados existen.
- [ ] 7.2 Ejecutar en `arch/`: `terraform fmt -check -recursive`, `init -backend=false` + `validate` + `test` en `bootstrap`, `modules/hosting`, `modules/ci-identity` y `envs/dev`, `tflint --recursive --config "$(pwd)/.tflint.hcl"`, `checkov -d .` (omisiones justificadas en línea), `bash envs/dev/tests/import_test.sh`; y en la raíz `actionlint`, el test estructural, `verify_site_test.sh` y `shellcheck`. Verificación: todos en verde, salida resumida en el informe; `grep -rn "credentials_json\|private_key" .github arch` vacío.

## 8. docs — Guía del pipeline (depende de 2–7)

- [ ] 8.1 Añadir a `docs/guides/deploy-dev.md` la sección *Despliegue continuo*: qué hace cada workflow, requisitos (re-aplicar bootstrap, aplicar `envs/dev`), creación del entorno `dev` en GitHub y sus cuatro variables con `gh variable set --env dev` a partir de `terraform output`, protección recomendada de `develop`/`main` con los checks `ci / front` y `ci / workflows`, primer despliegue (`workflow_dispatch` sobre `main`), diagnóstico (permisos de la SA, variable ausente, token rechazado desde otra rama) y vuelta atrás (design, Migration Plan). Sin IDs reales (`turnix-dev-example`). Verificación: rutas y enlaces resuelven y los comandos citados existen en el repo.

## Workflow follow-up

- Con aprobación explícita del humano: re-aplicar `arch/bootstrap`, `terraform apply` de `arch/envs/dev`, crear el entorno `dev` de GitHub con sus variables y, cuando el workflow llegue a `main` (primera `release/*`), comprobar el primer despliegue automático o lanzarlo con `workflow_dispatch` sobre `main` (criterio de aceptación de la issue #5).
- Tras el merge de la PR en `develop`: `openspec archive front-deploy-pipeline`.
