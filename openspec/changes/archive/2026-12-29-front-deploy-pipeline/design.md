# Design

## Context

- El front se publica con `front/scripts/deploy.sh <project_id> <site_id> [app_env]` (cambio `gcp-static-deploy`, D3): construye con `pnpm build` y publica con `firebase target:apply` + `firebase deploy --only hosting:web`. Ya tiene tests (`front/scripts/deploy.test.ts`) y se reutiliza tal cual.
- `arch/` tiene `bootstrap/` (bucket de estado + APIs base, estado local, apply manual), `modules/hosting/` y `envs/dev/` (providers `google`/`google-beta` `~> 8.12`, backend GCS). Las APIs se habilitan en el bootstrap (D2 de `gcp-static-deploy`).
- No existe `.github/` ni ningún CI. El repositorio es `iduetxe/Turnix` (id numérico `1486946895`).
- `arch/AGENTS.md` prohíbe crear recursos fuera de `docs/architecture.md` sin cambio de OpenSpec + ADR: este cambio incluye ambos.
- Decisiones de alcance tomadas con el humano: ver `proposal.md`.

## Goals / Non-Goals

**Goals:**
- Pipeline declarativo, revisable en PR, que reutilice los comandos del front sin duplicar lógica.
- Cero credenciales de larga duración; acceso a GCP limitado a `main` de este repositorio.
- Workflows con tests estructurales y lint ejecutables en local y en CI.
- Estructura extensible a `back` y `solver` (otros jobs/workflows que reutilicen el mismo patrón).

**Non-Goals:**
- Ejecutar Terraform desde CI.
- Entornos efímeros o canales de *preview* por PR.
- Configurar por API la protección de ramas o del entorno de GitHub (lo hace el humano siguiendo la guía).

## Decisions

### D1. GitHub Actions con tres workflows y uno reutilizable
- `.github/workflows/front-checks.yml` (`on: workflow_call`): Node 22, `corepack enable pnpm`, `pnpm install --frozen-lockfile`, `lint`, `typecheck`, `test`, `build`, `pnpm exec playwright install --with-deps chromium` y `test:e2e`, con `working-directory: front`. Única definición de las comprobaciones.
- `.github/workflows/ci.yml` (`on: pull_request` a `develop` y `main`): job `front` que llama a `front-checks.yml` y job `workflows` (D5). Permisos `contents: read`.
- `.github/workflows/deploy-front.yml` (`on: push` a `main` y `workflow_dispatch`): job `checks` (llama a `front-checks.yml`) → job `deploy` (`needs: checks`, `environment: dev`).
Sin filtros `paths`: los checks requeridos con `paths` quedan pendientes para siempre en PRs que no tocan esas rutas, y en `main` "se despliega todo".
*Alternativas:* un único workflow con condiciones por evento (más difícil de leer y de testear); Cloud Build (requiere conectar el repo a GCP y otro sistema de configuración). Descartadas.

### D2. Job de despliegue
`permissions: { contents: read, id-token: write }` solo en este job. Pasos: comprobar que las cuatro variables del entorno `dev` (`GCP_PROJECT_ID`, `FIREBASE_SITE_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_DEPLOY_SERVICE_ACCOUNT`) no están vacías (falla con el nombre de la que falta) → checkout → Node 22 + pnpm + `pnpm install --frozen-lockfile` → `google-github-actions/auth` con `workload_identity_provider` y `service_account` (genera un fichero de credenciales `external_account` y exporta `GOOGLE_APPLICATION_CREDENTIALS`, que la Firebase CLI usa como ADC) → `npm install -g firebase-tools@<versión fijada>` → `front/scripts/deploy.sh "$GCP_PROJECT_ID" "$FIREBASE_SITE_ID" dev` → verificación (D3). `workflow_dispatch` solo es útil desde `main`: desde otra rama la federación rechaza el token (D4).
`concurrency: { group: deploy-front-dev, cancel-in-progress: false }` en el workflow de despliegue: serializa sin cancelar el despliegue en curso.
Las variables viven en el **entorno** `dev` de GitHub (no son secretos: son identificadores) para que el futuro `prod` tenga las suyas y reglas de protección propias.

### D3. Verificación tras publicar
Paso `bash` con `curl -sS -o body -w '%{http_code}'` sobre `https://$FIREBASE_SITE_ID.web.app/` y `/cualquier/ruta`, con reintentos breves (propagación de la CDN), comprobando 200 y `<title>` con `Turnix`; si falla, imprime URL y código y sale con ≠ 0. Se escribe como script `.github/scripts/verify-site.sh <url_base>` para poder testearlo y pasar `shellcheck`.

### D4. Workload Identity Federation (`arch/modules/ci-identity/`)
Módulo genérico (sin valores de entorno) con:
- `google_iam_workload_identity_pool` `turnix-<env>-github` y `google_iam_workload_identity_pool_provider` `github` (issuer `https://token.actions.githubusercontent.com`), `attribute_mapping` de `google.subject`, `attribute.repository`, `attribute.repository_id` y `attribute.ref`, y `attribute_condition` = `assertion.repository_id == "<id>" && assertion.ref == "<ref permitido>"`. Se usa el **id numérico** del repo para evitar suplantación si el nombre se libera y se reutiliza.
- `google_service_account` `turnix-<env>-front-deploy` y `google_service_account_iam_member` `roles/iam.workloadIdentityUser` para `principalSet://…/attribute.repository_id/<id>`.
- `google_project_iam_member` con `roles/firebasehosting.admin` y `roles/serviceusage.serviceUsageConsumer` (la Firebase CLI factura las llamadas al proyecto). Firebase Hosting no admite IAM por site, así que el alcance mínimo es el proyecto.
- Variables: `project_id`, `environment`, `github_repository_id`, `allowed_ref` (por defecto `refs/heads/main`). Salidas: `workload_identity_provider` (nombre completo) y `service_account_email`.
`envs/dev` lo instancia con `github_repository_id` desde `terraform.tfvars` (valor ficticio en el `.example`) y expone ambas salidas para copiarlas a las variables del entorno `dev` de GitHub.
El bootstrap añade `iam`, `iamcredentials` y `sts` a sus APIs base (coherente con D2 de `gcp-static-deploy`); requiere re-aplicar el bootstrap (idempotente).
*Alternativa:* clave JSON de una service account en *GitHub secrets*: credencial de larga duración, descartada con el humano.

### D5. Tests y lint de los workflows
- **`actionlint`** (binario Go único, sin runtime): sintaxis, expresiones y `shellcheck` de los bloques `run`. En CI se ejecuta con su acción oficial/imagen fijada por versión.
- **Test estructural** `.github/tests/test_workflows.py` (`python3 -m unittest`, **PyYAML**): `deploy-front.yml` solo se dispara con `push` a `main` y `workflow_dispatch`; `deploy` depende de `checks`; `id-token: write` solo en `deploy`; `environment: dev`; `concurrency` sin cancelación; `ci.yml` no tiene `id-token` ni pasos de despliegue; ningún workflow usa `credentials_json` ni secretos de GCP; todas las acciones de terceros fijadas por SHA de commit; variables de entorno leídas de `vars.*`.
- **`.github/tests/verify_site_test.sh`**: ejecuta `verify-site.sh` contra un `curl` falso en un `PATH` controlado (200 + título, 404, título sin `Turnix`) y `shellcheck`.
*Alternativas:* `act` (ejecuta los workflows en Docker; pesado y no reproduce OIDC); tests en Node (no hay parser YAML sin dependencia). PyYAML ya está disponible en local y en los runners se instala con `pip`.

### D6. Fijación de versiones
Acciones de terceros (`actions/checkout`, `actions/setup-node`, `google-github-actions/auth`, la de `actionlint`) fijadas por SHA con comentario de versión; `firebase-tools` con versión exacta; Node 22 y pnpm por `packageManager` de `front/package.json` vía corepack.

### D7. Responsabilidad sobre `.github/`
El agente de `arch/` escribe `.github/workflows/`, `.github/scripts/` y `.github/tests/`, como extensión explícita de su carpeta (CI/CD es infraestructura). El orquestador actualiza `AGENTS.md` raíz (tabla de responsabilidades y estructura) y el agente de `arch/` su `arch/AGENTS.md` (estructura, comandos y guardrails: nada de `pull_request_target`, nada de secretos de GCP, `id-token: write` solo en jobs de despliegue de `main`).

### Dependencias nuevas
- **actionlint** (herramienta de lint, local y CI). **PyYAML** (solo para el test estructural). **google-github-actions/auth** (acción oficial de Google para WIF). **firebase-tools** en el runner (ya era requisito del despliegue manual).
- Ninguna dependencia nueva de aplicación en `front/`.

## Risks / Trade-offs

- [La Firebase CLI con credenciales `external_account` puede pedir permisos no previstos (p. ej. `firebase.projects.get`)] → el primer despliegue se lanza por `workflow_dispatch` desde `main` y se revisa; si falta un permiso, se añade el rol predefinido mínimo en un cambio y se documenta. Alternativa de respaldo: `token_format: access_token` y pasar el token a la CLI.
- [Variables del entorno `dev` mal copiadas] → paso inicial que valida que existen; la guía indica copiarlas de `terraform output`.
- [Checks requeridos no configurados en GitHub] → la guía recomienda la protección de `develop` y `main` con los checks del CI (previstos `front / front` y `workflows`, a confirmar en la primera PR); no se automatiza.
- [Un merge directo a `main` sin PR] → GitFlow y hooks lo prohíben; aun así el job `checks` actúa de puerta.
- [El pool de WIF borrado queda en *soft delete* 30 días y su id no se puede reutilizar] → no destruir el módulo salvo necesidad; documentado en la guía.
- [`e2e` lento o inestable en CI] → solo Chromium, `--with-deps`, sin reintentos que oculten fallos.

## Migration Plan

1. Humano: re-aplicar `arch/bootstrap` (nuevas APIs) y `terraform apply` de `envs/dev` (módulo `ci-identity`), con aprobación explícita tras revisar el plan.
2. Humano: crear el entorno `dev` en GitHub y las variables `GCP_PROJECT_ID`, `FIREBASE_SITE_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_DEPLOY_SERVICE_ACCOUNT` (`gh variable set --env dev …`) a partir de `terraform output`.
3. Mergear esta PR en `develop`: empiezan a correr los checks de PR.
4. Primer despliegue: merge de una `release/*` en `main` (o `workflow_dispatch` sobre `main`) y comprobación del job.
5. Vuelta atrás: desactivar el workflow (`gh workflow disable deploy-front.yml`), volver a la versión anterior desde la consola de Firebase (Hosting → historial de versiones → *Revertir*) o con `front/scripts/deploy.sh` sobre un commit anterior y, si hace falta, revocar el acceso quitando el binding `workloadIdentityUser` (con aprobación).
