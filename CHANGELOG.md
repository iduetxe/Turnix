# Changelog

Todos los cambios relevantes de Turnix se documentan en este fichero.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [versionado semántico](https://semver.org/lang/es/). Cada versión se publica en `main` con el tag `vX.Y.Z` (GitFlow, ver [`AGENTS.md`](AGENTS.md)).

## [0.4.0] - 2027-01-01

Cuarta versión: sistema de autenticación completo (#24). Firebase Auth sin registro público, Cloud SQL privado, usuarios y `GET /api/v1/me` en el back, y login con rutas protegidas en el front, sobre una base de componentes UI y un harness de arquitectura para el front y el back.

### Añadido

- **Decisión de autorización** (#25, cambio `auth-authorization-docs`): ADR 0002. Firebase solo identifica y la autorización se resuelve en la BD en cada petición, con el Servicio en la ruta (`/api/v1/services/{service_id}/...`). Contrato `bearerAuth` y `GET /api/v1/me`, y guía del primer superadministrador.
- **Infraestructura de autenticación y base de datos en `dev`** (#26, cambio `auth-database-infra`):
  - Firebase Auth / Identity Platform con email y contraseña, sin registro público.
  - Cloud SQL PostgreSQL 17 solo con IP privada y autenticación IAM, sin contraseñas de BD (ADR 0003).
  - Red privada con Direct VPC egress, job de administración `turnix-dev-back-admin` y acceso de personas con Cloud SQL Studio.
- **Autenticación del back** (#27, cambio `back-auth-users`):
  - Tabla `users` con migraciones Alembic, verificación del ID token de Firebase (401/403) y `GET /api/v1/me`.
  - Comando idempotente `create-superadmin` en la CLI `turnix-back`.
  - Errores en `application/problem+json`.
  - Postgres 17 en `docker compose` para los tests de integración.
- **Autenticación del front** (#28, cambio `front-auth`):
  - Pantallas de inicio de sesión (sin registro) y de recuperación de contraseña.
  - Todas las rutas protegidas; tras entrar se vuelve a la ruta pedida.
  - ID token en las llamadas al back: un 401 cierra la sesión y un 403 muestra «Acceso no autorizado».
  - «Hola, <nombre>» y «Cerrar sesión» en la cabecera.
  - App web de Firebase en Terraform y sus variables en `deploy-front.yml`.
  - Script `arch/scripts/dev-local.sh` y guía `docs/guides/local-dev.md` para arrancar todo en local.
- **Componentes UI base** (#34, cambio `ui-base-components`): paleta de Turnix como tokens con test de contraste WCAG, `Button`, `Input`, `Select`, `Textarea` y `Field` accesibles, cabecera con logo centrado y favicon, y catálogo `/catalogo-ui` fuera de producción.
- **Arquitectura del front en el harness** (#33, cambio `front-harness`): ADR 0004, capas con fronteras aplicadas por ESLint, reglas no negociables (textos literales, `fetch` fuera de `api/`, cobertura mínima del 80 %, JS inicial ≤ 250 kB gzip…), cliente de API generado desde `openapi.yaml`, React Router y TanStack Query.

### Cambiado

- **Estructura del back por módulos** (#27): `core/` y un paquete por concepto, comprobado con import-linter en local, en el `pre-commit` y en CI.
- **Hooks de Git** (#27, #33): el `pre-commit` ejecuta `lint-imports` si el commit toca `back/` y `pnpm lint` y `pnpm typecheck` si toca `front/`. Hook de Claude Code que pasa ESLint en cada edición del front.
- **Contrato OpenAPI** (#27): versión 0.2.0 con `bearerAuth` y `GET /api/v1/me`.

## [0.3.0] - 2026-12-30

Tercera versión: el back se despliega automáticamente con cada release, igual que el front, y el PRD incorpora el rol de superadministrador de plataforma.

### Añadido

- **Despliegue continuo del back** (#16, cambio `back-deploy-pipeline`): workflow `deploy-back.yml` en cada push a `main`.
  - Repite las comprobaciones del back y, solo si pasan, construye la imagen, la sube a Artifact Registry y la despliega en `turnix-dev-back`.
  - Verifica tras publicar que `/health` responde y que `/api/v1/ping` devuelve la versión publicada.
  - Se ejecuta en paralelo al del front, con su propio grupo de concurrencia.
- **Identidad de despliegue del back sin claves** (#16): service account `turnix-dev-back-deploy` (Workload Identity Federation, solo desde `main`) con roles únicamente a nivel de recurso sobre el repositorio de imágenes, el servicio y su cuenta de ejecución.
- **Rol de superadministrador de plataforma** (#17): PRD 1.6 con los roles `SuperAdmin`, Administrador y Trabajador, y glosario único en `docs/glossary.md`.

### Cambiado

- **Versión publicada del back** (#16): `X.Y.Z-<sha7>` (versión de `back/pyproject.toml` y commit), tanto en la publicación automática como en la manual.
- **Scripts de publicación del back** (#16): `deploy-back.sh` y el nuevo `back-version.sh` pasan de `arch/scripts/` a `back/scripts/`, con tests pytest dentro de las comprobaciones del back.
- **Skill `create-release`** (#16): tras el tag comprueba también el despliegue del back.

## [0.2.0] - 2026-12-29

Segunda versión: API del back desplegada en Cloud Run con su contrato OpenAPI, el front mostrando el estado del API y un proceso de releases automatizado.

### Añadido

- **Esqueleto del back** (#6, cambio `back-skeleton`):
  - API FastAPI (Python 3.12, uv) con `GET /health` y `GET /api/v1/ping`, que devuelve `pong` y la versión desplegada.
  - CORS limitado a los orígenes configurados.
  - Imagen Docker sin root.
  - Tests unitarios, de integración HTTP y de contrato.
- **Contrato OpenAPI front ↔ back** (#6): `docs/contracts/openapi.yaml` se genera desde el back. El hook `pre-commit` rechaza los commits con el contrato desactualizado.
- **Despliegue del back en `dev`** (#6):
  - Módulos de Terraform `registry` (Artifact Registry) y `run-service` (Cloud Run), y servicio `turnix-dev-back` con una cuenta de servicio propia sin roles.
  - Script `arch/scripts/deploy-back.sh` para construir la imagen en local, publicarla y desplegarla.
- **Estado del API en el front** (#6): la página inicial llama a `/api/v1/ping` y muestra la respuesta, o un aviso si el API no responde. La URL base se configura con `VITE_API_BASE_URL`.
- **Comprobaciones del back en CI** (#6): lint, tipos, tests y contrato en cada PR (`back-checks.yml`).
- **Releases automatizadas** (#12, cambio `release-script`): skill `create-release` y script `arch/scripts/create-release.sh`.
  - Crean `release/X.Y.Z` desde `develop` e integran `main`.
  - Suben las versiones del front y del back y añaden la sección al `CHANGELOG.md`.
  - Abren las PRs contra `main` y contra `develop` y, tras el merge, crean el tag y la GitHub Release.
- **Especificaciones consolidadas** en `openspec/specs/`: `api-service`, `api-contract`, `api-deployment` y `web-api-status`.

### Cambiado

- **Despliegue continuo del front** (#6): exige la variable `BACK_API_URL` del entorno `dev` de GitHub y la pasa al build como `VITE_API_BASE_URL`.

## [0.1.0] - 2026-12-29

Primera versión: base de despliegue en Google Cloud y esqueleto publicable del front, con despliegue continuo desde `main`.

### Añadido

- **Harness del monorepo** (#2): `AGENTS.md` por carpeta, flujo GitHub Project → OpenSpec → GitFlow, hooks de Git (`.githooks/`) y skills de trabajo.
- **Infraestructura en GCP para `dev`** (#1, cambio `gcp-static-deploy`):
  - `arch/bootstrap/`: bucket GCS del estado remoto de Terraform y APIs base.
  - `arch/modules/hosting/` y `arch/envs/dev/`: Firebase sobre el proyecto existente y site de Firebase Hosting.
  - Tests de Terraform con proveedores simulados, `tflint` y `checkov`.
- **Esqueleto del front** (#1): SPA con Vite, React 18, TypeScript estricto, Tailwind y react-i18next; página inicial en español con el entorno; tests unitarios, e2e y de accesibilidad (axe a 375 y 1280 px); publicación en Firebase Hosting con `front/scripts/deploy.sh`.
- **Despliegue continuo del front** (#5, cambio `front-deploy-pipeline`):
  - CI en cada PR contra `develop` y `main`: comprobaciones del front y validación de los workflows.
  - Cada push a `main` repite las comprobaciones y, si pasan, publica el front en el site de `dev` y verifica la URL. Los despliegues no se solapan.
  - Identidad de despliegue sin claves con Workload Identity Federation, limitada a este repositorio y a `refs/heads/main` (`arch/modules/ci-identity/`); service account con permisos mínimos sobre Firebase Hosting.
- **Documentación**: arquitectura, [ADR 0001](docs/adr/0001-ci-cd-github-actions-wif.md) (CI/CD con GitHub Actions y WIF) y guía de despliegue de `dev` ([`docs/guides/deploy-dev.md`](docs/guides/deploy-dev.md)).
- **Especificaciones consolidadas** en `openspec/specs/`: `infrastructure-bootstrap`, `web-hosting`, `web-app-shell` y `continuous-delivery`.

[0.4.0]: https://github.com/iduetxe/Turnix/releases/tag/v0.4.0
[0.3.0]: https://github.com/iduetxe/Turnix/releases/tag/v0.3.0
[0.2.0]: https://github.com/iduetxe/Turnix/releases/tag/v0.2.0
[0.1.0]: https://github.com/iduetxe/Turnix/releases/tag/v0.1.0
