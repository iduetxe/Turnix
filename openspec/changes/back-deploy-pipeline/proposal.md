# Proposal

Issue: [#16 — Pipeline de despliegue del back](https://github.com/iduetxe/Turnix/issues/16)

## Why

Hoy, al mergear una versión en `main`, el pipeline solo publica el front (`deploy-front.yml`, cambio `front-deploy-pipeline`). El back se publica a mano con `arch/scripts/deploy-back.sh` desde el portátil de una persona con credenciales de usuario (cambio `back-skeleton`), así que front y back de una misma versión pueden divergir y la publicación del API depende de alguien. La issue #16 pide que **cada versión despliegue también el back**, con las mismas garantías que el front: sin claves, con las comprobaciones como puerta y verificado tras publicar.

Cubre la capa *API — Cloud Run (FastAPI)* de `docs/architecture.md` §2 y §7 (despliegue continuo). No añade funcionalidad de producto del PRD; es la base operativa para entregar las de PRD §5–§6.

## What Changes

- **Despliegue continuo del back desde `main`**: nuevo workflow `deploy-back.yml` que, en cada push a `main` (merge de `release/*` o `hotfix/*`) o con `workflow_dispatch` sobre `main`, repite las comprobaciones del back (`back-checks.yml`) y, solo si pasan, construye la imagen, la sube a Artifact Registry y la despliega en `turnix-dev-back` reutilizando el script de publicación del back. Es independiente de `deploy-front.yml` (se ejecutan en paralelo) y serializa sus propios despliegues.
- **Versión del back publicada `X.Y.Z-<sha>`**: la imagen y `APP_VERSION` (lo que devuelve `/api/v1/ping`) se etiquetan con la versión de `back/pyproject.toml` seguida del commit corto de 7 caracteres (p. ej. `0.3.0-3f2c1ab`). Un nuevo script `back-version.sh` la calcula y `deploy-back.sh` la usa por defecto, de modo que la publicación manual y la automática etiquetan igual.
- **Verificación tras publicar**: el pipeline comprueba que `/health` responde 200 y que `/api/v1/ping` responde 200 con exactamente la versión publicada; si no, el despliegue falla.
- **Scripts de publicación del back en `back/scripts/`**: `deploy-back.sh` (hoy en `arch/scripts/`) y el nuevo `back-version.sh` pasan a `back/scripts/`, igual que el front tiene `front/scripts/deploy.sh`; sus tests se escriben en pytest dentro de `back/tests/unit/scripts/` y se ejecutan con el resto de comprobaciones del back. La verificación tras publicar (`verify-back.sh`) se queda en `.github/scripts/`, junto a `verify-site.sh`.
- **Identidad de despliegue del back sin claves (`arch/`)**: el módulo `ci-identity` crea una segunda service account `turnix-<entorno>-back-deploy`, suplantable solo por el mismo repositorio y `main` vía Workload Identity Federation. `envs/dev` le concede roles **a nivel de recurso**: `roles/artifactregistry.writer` sobre `turnix-dev-images`, `roles/run.developer` sobre `turnix-dev-back` y `roles/iam.serviceAccountUser` sobre la SA de ejecución `turnix-dev-back`. Ningún rol de proyecto ni primitivo. Nuevas salidas para las variables de GitHub.
- **Configuración fuera del código**: el job lee del entorno `dev` de GitHub `GCP_PROJECT_ID`, `GCP_REGION` (nueva), `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` (nueva) y `BACK_API_URL`, y falla antes de autenticarse si falta alguna.
- **Documentación (`docs/`)**: `docs/architecture.md` (§4 identidad y §7 despliegue continuo con el back) y `docs/guides/deploy-dev.md` (§11: workflow del back, nuevas variables, primer despliegue, diagnóstico y vuelta atrás).

Decisiones tomadas con el humano: versión `X.Y.Z-<sha>`; SA de despliegue del back **separada** de la del front; workflow **independiente** del del front (se acepta una ventana corta con front nuevo y back anterior, o viceversa); scripts de publicación del back en **`back/scripts/`** (como el front), no en `arch/`.

Fuera de alcance: entorno `prod`; despliegue del `solver`; migraciones de base de datos en el despliegue (aún no hay Cloud SQL); `terraform apply` desde CI; ordenar front y back en un único workflow; configuración del entorno de GitHub, sus variables y la protección de ramas (la hace el humano siguiendo la guía). `terraform apply` de `envs/dev` lo ejecuta el humano.

No modifica ningún contrato de `docs/contracts/` (`/api/v1/ping` ya devuelve `version`; solo cambia su valor en los despliegues).

## Capabilities

### New Capabilities
<!-- Ninguna. -->

### Modified Capabilities
- `continuous-delivery`: añade el despliegue automático y verificado del back desde `main`, su puerta de comprobaciones, su versión publicada, su identidad sin claves con permisos mínimos y sus variables de entorno; la serialización de despliegues pasa a ser por entorno **y componente**.
- `api-deployment`: la versión por defecto de la publicación del back pasa de `<sha corto>` a `X.Y.Z-<sha corto>` (versión de `back/pyproject.toml` + commit).

## Impact

- Carpetas: `back/` (`scripts/` con `deploy-back.sh` y `back-version.sh`, sus tests en `tests/unit/scripts/`, `README.md`, `AGENTS.md` y `.dockerignore`; el código de la aplicación no cambia), `arch/` (`modules/ci-identity`, `envs/dev`, retirada de `scripts/deploy-back.sh` y, como extensión de `arch/` según ADR 0001, `.github/workflows/`, `.github/scripts/` y `.github/tests/`), `docs/` (arquitectura y guía) y la skill `create-release` (la actualiza el orquestador: el back ya se despliega con la release). No afecta a `front/` ni `solver/`.
- Sin impacto en el aislamiento multi-tenant: no se tocan datos de ningún Servicio.
- Dependencias nuevas: la acción `google-github-actions/setup-gcloud` (fijada por SHA) en el workflow; justificada en `design.md`. Ninguna en `back/`.
- Recursos reales nuevos en GCP (`dev`) solo tras `terraform apply` con aprobación del humano: 1 SA, su binding `workloadIdentityUser` y 3 bindings IAM a nivel de recurso. El humano añade `GCP_REGION` y `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` al entorno `dev` de GitHub.
- El primer despliegue automático del back ocurrirá en el siguiente merge a `main` (próxima release), no al mergear esta PR en `develop`.
