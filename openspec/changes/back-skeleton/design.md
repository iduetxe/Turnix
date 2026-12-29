# Design

## Context

- `back/` solo tiene `AGENTS.md`; `docs/contracts/` no existe; `.githooks/pre-commit` solo bloquea `main`/`develop`.
- `arch/` (cambio `gcp-static-deploy`, aún sin archivar) ya tiene `bootstrap/` (bucket de estado y APIs con `google_project_service`), `modules/hosting/` y `envs/dev/` con tests `terraform test` + `mock_provider`. Las APIs se habilitan en el bootstrap, nunca en los módulos (D2 de ese cambio).
- Ya están archivados `gcp-static-deploy` y `front-deploy-pipeline` (specs `web-app-shell`, `web-hosting`, `infrastructure-bootstrap`, `continuous-delivery`). `.github/` (CI de PRs con `front-checks.yml` y `ci.yml`; `deploy-front.yml` desde `main` con WIF) es responsabilidad del agente de `arch` (ADR 0001); `.github/tests/test_workflows.py` comprueba su estructura.
- `front/` tiene el esqueleto React con `src/lib/config.ts` (`VITE_APP_ENV`), i18n, Vitest, Playwright + axe y `scripts/deploy.sh <project_id> <site_id> [app_env]` probado con una CLI falsa.
- El humano quiere poder probar todo en local con la misma imagen que se publica.

Motivación en `proposal.md`; comportamiento en `specs/`.

## Goals / Non-Goals

**Goals:**
- Estructura de `back/` definitiva (según `back/AGENTS.md`) aunque hoy solo tenga dos endpoints.
- Contrato OpenAPI generado, versionado y protegido por el hook desde el primer endpoint.
- Módulo `run-service` reutilizable para el solver (privado por defecto).
- Ejecución local en tres niveles: proceso (`fastapi dev`), contenedor (`docker run`) y Cloud Run.

**Non-Goals:**
- Autenticación, base de datos, `docker-compose.yml`/`db-test`, solver, Cloud Tasks, `prod`, despliegue continuo del back.
- Logging JSON con `request_id` y errores `application/problem+json` (sin endpoints que los necesiten todavía).
- Dominio propio o rewrites de Hosting hacia Cloud Run (se usa la URL `*.run.app` y CORS, como pide la issue).

## Decisions

### D1. Excepción a la regla de integración con PostgreSQL (decisión del humano)
`AGENTS.md` exige un test de integración contra PostgreSQL en Docker para toda tarea del back que toque endpoints. En este cambio **no hay base de datos**: `/health` y `/api/v1/ping` no hacen consultas. Por decisión explícita del humano, las tareas de endpoints llevan un test de integración **HTTP** en `back/tests/integration/` que levanta la app real (`create_app()`, sin `dependency_overrides`) con `httpx.AsyncClient` + `ASGITransport`, marcado `@pytest.mark.integration`. No se crea `docker-compose.yml`, `.env.test` ni el `conftest.py` de BD: llegan con la primera issue con persistencia, que vuelve a la regla completa.

### D2. Estructura y arranque del back
`src/turnix_back/main.py` expone `create_app(settings: Settings | None = None) -> FastAPI` y `app = create_app()`. `config.py` define `Settings` (pydantic-settings): `app_version: str | None` (`APP_VERSION`) y `cors_allowed_origins: list[str]` (`CORS_ALLOWED_ORIGINS`, separada por comas; por defecto `http://localhost:5173,http://localhost:4173`). La versión por defecto sale de `importlib.metadata.version("turnix-back")` (`0.1.0` en `pyproject.toml`).
- `api/health.py`: router sin prefijo con `GET /health` (`operation_id="getHealth"`, respuesta `HealthResponse`).
- `api/v1/router.py`: `api_v1_router = APIRouter(prefix="/api/v1")` que incluye `api/v1/ping.py` (`operation_id="getPing"`, respuesta `PingResponse`). Cuando llegue Firebase Auth bastará con `APIRouter(prefix="/api/v1", dependencies=[Depends(current_user)])`; el test de la spec lo demuestra registrando una dependencia de prueba vía un parámetro de `create_app` / `include_router(..., dependencies=...)`.
- `schemas/health.py` y `schemas/ping.py`: modelos Pydantic (`status: Literal["ok"]`; `message: Literal["pong"]`, `version: str`).
- `operation_id` explícitos para que el contrato y el cliente del front tengan nombres estables.
*Alternativa:* `/api/v1/health`. Descartada: la sonda de Cloud Run no debe depender del router al que se colgará la autenticación.

### D3. CORS
`CORSMiddleware` de Starlette con `allow_origins=settings.cors_allowed_origins`, `allow_methods=["GET","POST","PUT","PATCH","DELETE","OPTIONS"]`, `allow_headers=["Authorization","Content-Type"]`, `allow_credentials=False` (el token irá en `Authorization: Bearer`, no en cookies) y `max_age=600`. Nunca `*`. En Cloud Run la lista la fija Terraform con los dos dominios del site (`web.app` y `firebaseapp.com`); los `localhost` solo son el valor por defecto local.

### D4. Contrato OpenAPI generado desde el back
- Módulo `turnix_back/openapi_export.py`, ejecutable con `uv run python -m turnix_back.openapi_export [--check] [--output PATH]` (por defecto `../docs/contracts/openapi.yaml`, relativo a `back/`).
- Serializa `create_app().openapi()` con `yaml.safe_dump(sort_keys=False, allow_unicode=True)` y salto de línea final: determinista. `info.version` es la constante `API_CONTRACT_VERSION = "0.1.0"` (versión del contrato), **no** `APP_VERSION`, para que el resultado no dependa del entorno.
- El documento declara `servers: [{url: "/"}]` y `security: []` en cada operación (hoy todas públicas), para que pase `@redocly/cli lint` sin errores con las reglas recomendadas sin relajarlas; Firebase Auth añadirá su `securityScheme` y cambiará `security` de las operaciones del router v1.
- `--check` compara el texto generado con el fichero; si difiere o no existe imprime en stderr `docs/contracts/openapi.yaml está desactualizado. Regenéralo con: cd back && uv run python -m turnix_back.openapi_export` y sale con 1.
- Orden en `tasks.md`: `docs` fija primero la convención (`docs/contracts/README.md`: el contrato se genera, no se edita a mano); el back implementa los endpoints y el exportador; después `docs` genera `openapi.yaml` con ese comando y lo valida con Redocly; por último el back añade el test de contrato (`tests/contract/test_openapi_in_sync.py`) que falla si difieren. Así ningún agente edita fuera de su carpeta y el contrato versionado es exactamente el generado.
*Alternativa:* escribir `openapi.yaml` a mano y comparar semánticamente. Descartada: FastAPI añade detalles (`title` de cada propiedad, nombres de esquemas) que obligarían a normalizar, y la issue pide generarlo desde el back.

### D5. Hook `pre-commit` (grupo «repo», decisión del humano)
Los ficheros de la raíz (`.githooks/`, `AGENTS.md`) no pertenecen a ninguna carpeta con agente: se crea un grupo de tareas `repo` con su propio agente, que solo toca esos ficheros.
- Tras la comprobación de rama actual, `git diff --cached --name-only -- back/ docs/contracts/openapi.yaml`; si está vacío, termina (coste: un `git diff`).
- Si no hay `uv` en el `PATH`, rechaza con un mensaje que lo explica.
- Si no, ejecuta `(cd back && uv run --frozen python -m turnix_back.openapi_export --check)` y propaga su fallo con el mensaje de regeneración.
- POSIX `sh`, `shellcheck` limpio. Test `.githooks/tests/pre-commit_test.sh`: crea repos temporales, instala el hook con `core.hooksPath`, usa un `uv` falso en un `PATH` controlado que registra si se invoca y cuyo resultado se controla por variable; cubre los cinco escenarios de la spec. La verificación final repite el escenario real (con `uv` de verdad) en la rama.
*Alternativa:* `pre-commit` (framework Python). Descartada: dependencia nueva para todo el repo por un solo check.
*Limitación aceptada:* la comprobación usa el árbol de trabajo, no solo el índice; con cambios parcialmente preparados puede dar un falso verde/rojo. Se documenta.

### D6. Imagen del back
`back/Dockerfile` multietapa: `python:3.12-slim` + binario de `uv` copiado de `ghcr.io/astral-sh/uv` (versión fijada); `uv sync --frozen --no-dev` en la etapa de build; etapa final con el `.venv` y `src/`, usuario `app` (UID 10001), `ARG APP_VERSION=dev` → `ENV APP_VERSION`, `EXPOSE 8080` y `CMD` con `uvicorn turnix_back.main:app --host 0.0.0.0 --port ${PORT:-8080}` (forma shell para expandir `PORT`). `.dockerignore` excluye `.venv`, tests y cachés. Se verifica con `docker build` + `docker run` + `curl` (escenarios de la spec).

### D7. Ejecución en local (pregunta del humano)
Tres niveles, documentados en `back/README.md` y `docs/guides/deploy-dev.md`:
1. **Proceso:** `uv run fastapi dev src/turnix_back/main.py` (puerto 8000) + `pnpm dev` en `front/` (5173, `VITE_API_BASE_URL` por defecto `http://localhost:8000`). CORS ya permite `localhost:5173`.
2. **Contenedor (misma imagen que Cloud Run):** `docker build -t turnix-back back/` y `docker run --rm -p 8000:8080 turnix-back`; el front sigue apuntando a `http://localhost:8000`.
3. **dev en GCP:** script de `arch/` (D9).
Por eso la publicación usa Docker local + push: la imagen probada en el nivel 2 es la que se sube.

### D8. Infraestructura del back
- **Bootstrap:** se añaden `run.googleapis.com` y `artifactregistry.googleapis.com` a `base_apis` (`iam.googleapis.com` ya está; requiere re-aplicar el bootstrap; lo hace el humano).
- **`modules/registry`:** `google_artifact_registry_repository` (`DOCKER`, `turnix-<env>-images`, etiquetas). Variables `project_id`, `region`, `environment`.
- **`modules/run-service`:** `google_service_account` (`turnix-<env>-<component>`), `google_cloud_run_v2_service` (`min_instance_count = 0`, `max_instance_count` variable con valor por defecto 2, `ingress` variable, `env` como mapa, sonda de vida HTTP opcional en `liveness_path`, `deletion_protection = false` en dev vía variable), y `google_cloud_run_v2_service_iam_member` con `allUsers` **solo** si `public = true` (por defecto `false`). `lifecycle.ignore_changes` sobre la imagen del contenedor, `client` y `client_version`, porque las publicaciones las hace `gcloud`. Imagen inicial por defecto `us-docker.pkg.dev/cloudrun/container/hello` para que el primer `apply` no dependa de una imagen todavía inexistente.
- **`envs/dev`:** instancia `registry` y `run-service` (`component = "back"`, `public = true`, `liveness_path = "/health"`, `env = { CORS_ALLOWED_ORIGINS = "https://${site_id}.web.app,https://${site_id}.firebaseapp.com" }`); salidas `back_url` y `back_image_repository`.
- **checkov:** el acceso `allUsers` del back se omite en línea con justificación (la autenticación es de la aplicación, `arch/AGENTS.md`).
- La SA del back no recibe roles en este cambio (escribir logs a stdout no necesita permisos); los permisos de Cloud SQL, secretos y Cloud Tasks llegarán con sus cambios.

### D9. Script de publicación del back
`arch/scripts/deploy-back.sh <project_id> <region> [version]` (versión por defecto `git rev-parse --short HEAD`), `bash` con `set -euo pipefail`: valida argumentos, comprueba `docker` y `gcloud`, ejecuta `docker build --platform linux/amd64 --build-arg APP_VERSION=<version> -t <region>-docker.pkg.dev/<project>/turnix-dev-images/back:<version> <repo>/back`, `docker push` y `gcloud run services update turnix-dev-back --image ... --region ... --project ...`. Requiere `gcloud auth configure-docker <region>-docker.pkg.dev` (documentado). Test `arch/scripts/tests/deploy_back_test.sh` con `docker`/`gcloud` falsos que registran sus llamadas (sin argumentos, herramienta ausente, build fallido, caso feliz) + `shellcheck`. El script lee `back/` pero no lo modifica (`arch/AGENTS.md`).

### D10. Front
- `src/lib/config.ts`: `getApiBaseUrl()` (`VITE_API_BASE_URL`, por defecto `http://localhost:8000`, sin barra final).
- `src/lib/api.ts`: `fetchPing(signal?)` con `fetch` nativo; valida la forma (`message === "pong"`, `version` string) y lanza error si no. Tipos escritos a mano y alineados con `openapi.yaml`; el cliente generado (`openapi-typescript`/`openapi-fetch`) llegará cuando haya más endpoints (sin dependencias nuevas ahora).
- `src/app/ApiStatus.tsx`: componente con estados `loading | ok | error`, región `role="status"`, textos en `es.json`; se monta en `HomePage`.
- `scripts/deploy.sh`: exige `VITE_API_BASE_URL` en el entorno antes del build; `.env.example` la documenta. e2e: Playwright intercepta `**/api/v1/ping` con `page.route` (sin depender del back real).

### D13. CI del back y URL del API en el despliegue continuo (decisión del humano)
- `.github/workflows/back-checks.yml` (`workflow_call`, mismo patrón que `front-checks.yml`): checkout sin credenciales persistidas, `astral-sh/setup-uv` fijado por SHA, `uv sync --frozen`, `ruff check`, `ruff format --check`, `mypy src`, `pytest` y `python -m turnix_back.openapi_export --check`, con `working-directory: back`. `ci.yml` añade el job `back` que lo invoca. Nunca despliega ni pide `id-token`.
- `deploy-front.yml`: `BACK_API_URL` se añade a la lista de variables obligatorias del paso de comprobación y se exporta como `VITE_API_BASE_URL` en el paso de publicación. El orden importa: la variable se crea en GitHub tras el primer despliegue del back (`terraform output -raw back_url`), antes del siguiente merge en `main`.
- `.github/tests/test_workflows.py` se amplía (TDD) para ambos cambios; `actionlint` y `shellcheck` siguen en verde.
*Alternativa:* comprobaciones del back dentro de `ci.yml` sin workflow reutilizable. Descartada: rompe el patrón de `front-checks.yml`, que permitirá usarlo como puerta del futuro `deploy-back.yml`.

### D11. Dependencias nuevas (back)
- `fastapi[standard]`: framework fijado en `back/AGENTS.md`; el extra trae `uvicorn` (servidor del contenedor) y la CLI `fastapi dev`.
- `pydantic-settings`: configuración por variables de entorno (`back/AGENTS.md`).
- `uv_build` (solo backend de build en `pyproject.toml`, no dependencia de ejecución): instala el paquete para que `importlib.metadata` resuelva su versión.
- `pyyaml`: serializar el contrato en YAML (`openapi.yaml`, formato de `docs/AGENTS.md`).
- Desarrollo: `ruff`, `mypy`, `pytest`, `pytest-asyncio`, `httpx` (stack de `back/AGENTS.md`) y `types-PyYAML` (tipos de `pyyaml` para `mypy --strict`).
Front y arch: ninguna dependencia nueva (providers `google` ya fijados).

### D12. Multi-tenant
No se tocan datos de ningún Servicio: los endpoints no leen ni escriben datos de tenant. Sin impacto en el aislamiento; los tests de aislamiento llegarán con el primer endpoint de tenant.

## Risks / Trade-offs

- [La imagen `hello` inicial no tiene `/health`] → su servidor responde `200` en cualquier ruta, así que la sonda pasa hasta la primera publicación; el plan lo deja explícito en el README de `envs/dev`.
- [`gcloud run services update` añade campos que Terraform vería como deriva] → `ignore_changes` sobre imagen, `client` y `client_version`; cualquier otra deriva aparece en `plan` y se revisa.
- [El hook usa el árbol de trabajo o no está activado] → documentado; el test de contrato del back y el job `back` del CI son la segunda y tercera red.
- [`BACK_API_URL` sin crear en GitHub al mergear en `main`] → el job de despliegue falla antes de autenticarse con un mensaje explícito; la guía indica crearla tras publicar el back.
- [Back público en `*.run.app`] → acceso intencionado (sin datos ni autenticación todavía); escala a cero y `max_instance_count = 2` limitan el coste de abuso.
- [Arquitectura de la máquina local] → `--platform linux/amd64` en el script de publicación; en local se puede construir para la arquitectura nativa.
- [El bootstrap necesita re-aplicarse para las APIs nuevas] → paso explícito en la guía, antes del `apply` de `envs/dev`.

## Migration Plan

1. Humano: re-aplicar `arch/bootstrap` (APIs nuevas) y `terraform apply` de `envs/dev` (crea registry, SA y servicio con la imagen `hello`).
2. Humano: `gcloud auth configure-docker europe-southwest1-docker.pkg.dev` y `arch/scripts/deploy-back.sh <project_id> europe-southwest1`.
3. Humano: crear la variable `BACK_API_URL` en el entorno `dev` de GitHub con `terraform -chdir=arch/envs/dev output -raw back_url`, y publicar el front (a mano con `VITE_API_BASE_URL=... front/scripts/deploy.sh <project_id> <site_id>` o con el despliegue continuo desde `main`).
4. Comprobar `curl -sf <back_url>/health`, `<back_url>/api/v1/ping` y la página del front sin errores de CORS.

Vuelta atrás: `gcloud run services update-traffic` a la revisión anterior, o volver a publicar una versión previa con el script; el front se revierte desde el historial de releases de Firebase Hosting.
