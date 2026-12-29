# Proposal

> Origen: issue [#6](https://github.com/iduetxe/Turnix/issues/6) de `iduetxe/Turnix` — «Esqueleto del back en Cloud Run con endpoint tonto y contrato OpenAPI». Rama `feature/6-back-skeleton`.

## Why

`back/` solo contiene su `AGENTS.md`: no hay API, ni imagen, ni servicio en Cloud Run, y `docs/contracts/` no existe. Antes de añadir Firebase Auth, Cloud SQL o el solver hay que validar el circuito completo **front → back** en `dev` (despliegue, CORS, URL del API en el front) y fijar desde el primer endpoint que el contrato OpenAPI se genera desde el back y nunca se desincroniza.

Cubre la base técnica de PRD §6 (aplicación web responsive con API) y la arquitectura de `docs/architecture.md` §2 (Cloud Run para el back, Artifact Registry) y §6 (contrato `openapi.yaml`). No implementa ninguna funcionalidad de negocio del PRD.

## What Changes

- **back/**: esqueleto FastAPI según `back/AGENTS.md` (uv, ruff, mypy `--strict`, pytest, Dockerfile) con:
  - `GET /health` (liveness, fuera del prefijo versionado).
  - `GET /api/v1/ping` → `{"message": "pong", "version": "<versión desplegada>"}`.
  - Router `/api/v1` preparado para colgar después `Depends(current_user)` sin reestructurar.
  - CORS limitado a los orígenes configurados (dominios de Firebase Hosting en Cloud Run; `localhost` en desarrollo), aceptando la cabecera `Authorization`.
  - Comando reproducible para exportar el OpenAPI y para comprobar que el versionado está al día (`--check`).
- **docs/**: nace `docs/contracts/` con `openapi.yaml` **generado** desde el back y un `README.md` de contratos; guía de despliegue del back en `docs/guides/deploy-dev.md`. **Este cambio crea el contrato front ↔ back** (`docs/contracts/openapi.yaml`).
- **Raíz (`.githooks/`, `AGENTS.md`)**: `pre-commit` regenera el OpenAPI cuando el commit toca `back/` (o el propio contrato) y rechaza el commit si difiere del versionado, indicando cómo regenerarlo; los commits que no tocan `back/` no pagan ese coste. Se mantiene el rechazo de commits en `main`/`develop`.
- **arch/**: módulos `registry` (Artifact Registry) y `run-service` (Cloud Run genérico), servicio `turnix-dev-back` en `envs/dev` con cuenta de servicio propia sin roles, acceso público solo a este servicio y `CORS_ALLOWED_ORIGINS` derivado del site de Hosting; APIs `run`, `artifactregistry` e `iam` en el bootstrap; script de build (Docker local) y despliegue del back.
- **.github/** (responsabilidad del agente de `arch`, ADR 0001): nuevo `back-checks.yml` (lint, tipos, tests y `openapi_export --check`) invocado desde `ci.yml` en cada PR; `deploy-front.yml` lee la URL del API de la variable `BACK_API_URL` del entorno `dev` de GitHub y se la pasa al build del front. El despliegue continuo del back queda fuera de alcance.
- **front/**: la página inicial llama a `GET /api/v1/ping` (URL base en `VITE_API_BASE_URL`) y muestra la respuesta, o un aviso si el API no responde; `scripts/deploy.sh` exige la URL del API para el build.

## Capabilities

### New Capabilities
- `api-service`: comportamiento HTTP base del API del back — liveness, endpoint de comprobación versionado, prefijo `/api/v1` y política CORS.
- `api-contract`: el contrato OpenAPI del back versionado en `docs/contracts/`, su regeneración reproducible y el bloqueo de commits con el contrato desactualizado.
- `api-deployment`: despliegue del back en Cloud Run de `dev` — imagen en Artifact Registry, cuenta de servicio propia, acceso público solo al API y script de build/publicación.
- `web-api-status`: la aplicación web consulta el API al cargar y muestra su estado al usuario.

### Modified Capabilities
- `continuous-delivery`: se añaden las comprobaciones del back en cada PR y la URL del API (`BACK_API_URL`) pasa a ser configuración obligatoria del entorno `dev` de GitHub para el despliegue del front.

`web-app-shell` no cambia: el estado del API es una capacidad aparte (`web-api-status`) que se monta en la página inicial sin alterar sus requisitos.

## Impact

- **Carpetas**: `docs`, `back`, `front`, `arch` (incluido `.github/`) y ficheros de la raíz (`.githooks/pre-commit`, sección Git de `AGENTS.md`). `solver` no se toca.
- **Contratos**: se crea `docs/contracts/openapi.yaml` (OpenAPI 3.1, `info.version` `0.1.0`).
- **Dependencias nuevas**: back (`fastapi[standard]`, `pydantic-settings`, `pyyaml` y herramientas de calidad) justificadas en `design.md`; front ninguna.
- **GCP (`dev`)**: nuevos recursos Artifact Registry, cuenta de servicio y Cloud Run; APIs nuevas en el bootstrap. Ningún `apply` sin aprobación del humano.
- **GitHub**: nueva variable `BACK_API_URL` en el entorno `dev` (la crea el humano tras el primer despliegue del back); sin ella el despliegue continuo del front falla de forma explícita.
- **Fuera de alcance**: Firebase Auth y verificación de tokens, Cloud SQL / modelos / migraciones (y por tanto el `docker-compose` con `db-test`), solver y Cloud Tasks, `prod`, despliegue continuo del back, logging estructurado con `request_id`, errores `application/problem+json` (llegan con el primer endpoint que los necesite).
