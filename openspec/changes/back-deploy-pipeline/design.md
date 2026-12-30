# Design

## Context

Ver `proposal.md` (Why). Estado actual relevante:

- `deploy-front.yml` (push a `main` + `workflow_dispatch`): `checks` (reutiliza `front-checks.yml`) → `deploy` con `environment: dev`, `id-token: write`, comprobación de `vars.*`, WIF con `google-github-actions/auth`, publicación y `verify-site.sh`. Concurrencia `deploy-front-dev` sin cancelación.
- `back-checks.yml` ya existe como workflow reutilizable (`workflow_call`) "para la futura puerta del despliegue del back".
- `arch/scripts/deploy-back.sh <project_id> <region> [version]`: `docker build` → `docker push` → `gcloud run services update turnix-dev-back`; versión por defecto `git rev-parse --short HEAD`. Testeado con herramientas falsas (`arch/scripts/tests/deploy_back_test.sh`).
- `modules/ci-identity`: pool + proveedor OIDC restringido por `repository_id` y `refs/heads/main`, y una sola SA (`turnix-<env>-front-deploy`) con roles de proyecto de Firebase Hosting.
- `modules/registry` expone `repository_id`; `modules/run-service` expone `service_name`, `url` y `service_account_email`. `run-service` ignora cambios de imagen hechos por `gcloud`.
- `/api/v1/ping` devuelve `{"message": "pong", "version": <APP_VERSION o versión del paquete>}`.
- `create-release.sh` sube `version` en `back/pyproject.toml` en cada release.

## Goals / Non-Goals

**Goals:**
- Que el back se publique solo desde `main`, tras sus comprobaciones, con identidad sin claves y permisos de recurso, y se verifique la versión servida.
- Una sola fuente de la versión publicada, compartida por la publicación manual y la automática.
- No tocar `deploy-front.yml` ni su comportamiento.

**Non-Goals:**
- Orquestar el orden front/back; despliegues a `prod`; *rollback* automático; migraciones de BD; tráfico gradual (*canary*).

## Decisions

### D1. Workflow `deploy-back.yml` independiente, espejo de `deploy-front.yml`
`on: push: branches: [main]` y `workflow_dispatch`; `permissions: contents: read` a nivel superior. Jobs: `checks` (`uses: ./.github/workflows/back-checks.yml`) → `deploy` (`needs: checks`, `environment: dev` con `url: vars.BACK_API_URL`, `permissions: contents: read, id-token: write`, `timeout-minutes: 20`). `concurrency: { group: deploy-back-dev, cancel-in-progress: false }`.

Pasos de `deploy`: comprobar variables → `checkout` (`persist-credentials: false`) → calcular versión (D2) → `google-github-actions/auth` (WIF, SA del back) → `google-github-actions/setup-gcloud` → `gcloud auth configure-docker <region>-docker.pkg.dev --quiet` → `back/scripts/deploy-back.sh "$GCP_PROJECT_ID" "$GCP_REGION" "$BACK_VERSION"` → `.github/scripts/verify-back.sh "$BACK_API_URL" "$BACK_VERSION"`.

*Alternativa descartada:* un único `deploy.yml` back → front (decisión del humano: independientes; evita reestructurar el workflow del front y sus tests). Grupo de concurrencia propio para que front y back no se esperen.

### D2. Versión `X.Y.Z-<sha7>` calculada por un script del back
Nuevo `back/scripts/back-version.sh` (sin argumentos; opcionalmente la raíz del repo) que imprime `<version de [project] en back/pyproject.toml>-<git rev-parse --short=7 HEAD>` y falla con mensaje que nombra `back/pyproject.toml` si no encuentra la versión. Solo builtins de bash + `git` (lectura de `pyproject.toml` línea a línea dentro de la sección `[project]`, igual que `set_pyproject_version` de `create-release.sh`). El resultado se valida contra el patrón de etiqueta de Docker.

- `deploy-back.sh` usa `back-version.sh` cuando no recibe versión (cambia el default de `api-deployment`). La versión explícita sigue funcionando igual.
- El workflow llama a `back-version.sh` una vez, exporta `BACK_VERSION` a `$GITHUB_ENV` y lo pasa **explícitamente** a `deploy-back.sh` y a la verificación, para que ambos usen exactamente el mismo valor.
- `--short=7` fija la longitud (el `--short` a secas puede crecer según el repositorio) para que el escenario sea determinista.

*Alternativas descartadas:* solo `X.Y.Z` (no distingue hotfix sin subir versión ni re-ejecuciones); solo SHA (no muestra la release).

### D3. Identidad: segunda SA en `ci-identity`, roles de recurso en `envs/dev`
- `modules/ci-identity` crea `google_service_account.back_deploy` (`turnix-<env>-back-deploy`) con su `roles/iam.workloadIdentityUser` para el mismo `principalSet` por `repository_id` (la ref ya la filtra el proveedor). Nueva salida `back_deploy_service_account_email`. No concede roles de proyecto a esta SA.
- `envs/dev` concede, referenciando salidas de los módulos:
  - `google_artifact_registry_repository_iam_member` → `roles/artifactregistry.writer` sobre `module.registry.repository_id`.
  - `google_cloud_run_v2_service_iam_member` → `roles/run.developer` sobre `module.back.service_name`.
  - `google_service_account_iam_member` → `roles/iam.serviceAccountUser` sobre la SA `module.back.service_account_email` (necesario para `gcloud run services update`, que actúa como la SA de ejecución).
- Nuevas salidas de `envs/dev`: `back_deploy_service_account_email` y `region` (valores de las variables `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` y `GCP_REGION` de GitHub).

*Por qué en `envs/dev` y no en el módulo:* los recursos (repositorio, servicio, SA de ejecución) pertenecen a otros módulos; el entorno es quien los compone. *Alternativa descartada:* ampliar la SA del front (decisión del humano: mínimo privilegio por componente).

### D4. Verificación `verify-back.sh`
Nuevo `.github/scripts/verify-back.sh <url_base> <version_esperada>`, análogo a `verify-site.sh`: reintentos acotados (p. ej. 10 intentos, 6 s entre ellos) porque Cloud Run puede tardar en servir la nueva revisión o arrancar en frío; `curl` a `/health` (200) y a `/api/v1/ping` (200 y campo `version` igual al esperado). El JSON se lee con `python3 -c 'import json,sys; …'` (presente en el runner y en local), sin añadir `jq`. Mensajes de error con URL, código recibido y versión esperada/recibida. Test `.github/tests/verify_back_test.sh` con `curl` falso, y `shellcheck`.

### D5. `setup-gcloud` fijado por SHA
`deploy-back.sh` necesita `gcloud` (`run services update`) y el *credential helper* de Docker. Aunque la imagen `ubuntu-24.04` trae `gcloud`, se usa `google-github-actions/setup-gcloud` fijado por SHA completo con comentario de versión (regla de `test_workflows.py`) para no depender de la versión de la imagen del runner. Es la única dependencia nueva y es de CI. Docker y Buildx vienen en el runner.

### D6. Tests estructurales
`.github/tests/test_workflows.py` añade `DeployBackTest` con las mismas reglas que `DeployFrontTest` adaptadas: disparadores (`push` a `main` + `workflow_dispatch`), `checks` reutiliza `back-checks.yml` y es `needs` de `deploy`, `environment: dev`, `id-token: write` solo en `deploy`, concurrencia `deploy-back-dev` sin cancelación, las cinco `vars.*` comprobadas antes de `auth`, `auth` con `vars.GCP_BACK_DEPLOY_SERVICE_ACCOUNT` (nunca la del front), `back-version.sh` → `deploy-back.sh` con la versión → `verify-back.sh` en ese orden, sin identificadores codificados. El job `workflows` de `ci.yml` ejecuta también `verify_back_test.sh` (y ya ejecuta `shellcheck .github/scripts/*.sh .github/tests/*.sh`).

### D8. Scripts de publicación del back en `back/scripts/`, con tests en pytest
Decisión del humano durante la implementación: los scripts de publicación de cada componente viven en su carpeta, como `front/scripts/deploy.sh` (con su test `front/scripts/deploy.test.ts` en vitest). `deploy-back.sh` se mueve de `arch/scripts/` a `back/scripts/` y `back-version.sh` se crea allí; ambos pasan a ser del agente de `back/`. `arch/scripts/` conserva `create-release.sh`.

- Tests en el stack del back (pytest), no en bash: `back/tests/unit/scripts/test_back_version.py` y `test_deploy_back.py` ejecutan el script con `subprocess` y un `PATH` temporal que solo contiene herramientas falsas (`git`, `docker`, `gcloud`) que registran sus llamadas, y un `back/pyproject.toml` de ejemplo en un repositorio temporal. Sin red ni credenciales: cuentan como unitarios y entran en `uv run pytest`, así que `back-checks.yml` (PRs y puerta del despliegue) los ejecuta sin cambios en los workflows. Cubren los mismos casos que los tests bash que sustituyen.
- `shellcheck scripts/*.sh` queda como comando local en `back/AGENTS.md` (igual que hoy en `arch/`); no se añade a CI.
- `back/.dockerignore` excluye `scripts/`: no forman parte de la imagen.
- `verify-back.sh` se queda en `.github/scripts/` junto a `verify-site.sh`: es parte del workflow, no del componente.
- Las rutas relativas no cambian de profundidad (`back/scripts/` → raíz del repo a `../..`), así que la lógica de los scripts no cambia.

*Alternativa descartada:* mantenerlos en `arch/scripts/` (heredado de `back-skeleton` D9), incoherente con el front.

### D7. Impacto multi-tenant
Ninguno: no se leen ni escriben datos de ningún Servicio.

## Risks / Trade-offs

- [Ventana de incompatibilidad front/back al desplegar en paralelo] → Aceptada por el humano; los cambios del contrato son aditivos y versionados (`/api/v1`). Si un día se necesita orden estricto, se aborda en otro cambio.
- [Permisos insuficientes no detectables sin `apply`] (p. ej. que `gcloud`/Docker requieran `serviceusage.serviceUsageConsumer`) → La guía documenta el diagnóstico; si el primer despliegue real lo requiere, se añade en un cambio pequeño y explícito. Los tests de Terraform fijan el conjunto exacto de roles.
- [Imagen etiquetada sobrescrita al relanzar `workflow_dispatch` sobre el mismo commit] → Misma etiqueta, mismo contenido de código; aceptable. Las etiquetas por commit siguen siendo únicas.
- [Cloud Run tarda en servir la revisión] → Reintentos acotados en la verificación; si se agotan, el job falla, pero la nueva revisión ya puede estar sirviendo tráfico: la vuelta atrás es manual (Migration Plan).
- [`terraform apply` posterior revierte la imagen] → No: `run-service` ignora `image` (design D8 de `back-skeleton`).

## Migration Plan

1. (Humano) `terraform apply` de `arch/envs/dev`: solo altas (SA `turnix-dev-back-deploy`, su binding WIF y 3 bindings de recurso).
2. (Humano) Añadir al entorno `dev` de GitHub `GCP_REGION` (`terraform output -raw region`) y `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` (`terraform output -raw back_deploy_service_account_email`).
3. Tras el merge en `develop`, el primer despliegue automático llega con la siguiente release en `main`; también puede lanzarse `workflow_dispatch` sobre `main`.
4. Vuelta atrás: `gcloud run services update-traffic turnix-dev-back --to-revisions <revisión anterior>=100` o relanzar `deploy-back.sh` con la versión anterior; para retirar el pipeline, revertir el workflow y, con aprobación, eliminar la SA con `terraform apply`.
