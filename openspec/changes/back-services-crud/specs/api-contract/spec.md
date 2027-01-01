# Spec Delta

## MODIFIED Requirements

### Requirement: Contrato OpenAPI versionado
El repositorio SHALL contener `docs/contracts/openapi.yaml` (OpenAPI 3.1, `info.version` `0.3.0`) que describe `GET /health`, `GET /api/v1/ping`, `GET /api/v1/me` y `GET` y `POST /api/v1/services` con sus esquemas, y que es válido según un linter de OpenAPI. `GET /api/v1/me` SHALL declarar `operationId` `getMe`, el esquema de seguridad `bearerAuth` (HTTP bearer, `bearerFormat: JWT`) y las respuestas `200`, `401` y `403`. `GET /health` y `GET /api/v1/ping` MUST NOT exigir seguridad.

#### Scenario: Contrato presente y válido
- **WHEN** se ejecuta `npx @redocly/cli lint docs/contracts/openapi.yaml`
- **THEN** termina sin errores
- **AND** el documento declara `openapi: 3.1.0`, `info.version` `0.3.0` y las rutas `/health`, `/api/v1/ping`, `/api/v1/me` y `/api/v1/services`

#### Scenario: Seguridad de GET /api/v1/me
- **WHEN** se lee la operación `GET /api/v1/me` en `docs/contracts/openapi.yaml`
- **THEN** su `operationId` es `getMe`, exige `bearerAuth` y declara las respuestas `200` (`name`, `email`, `is_super_admin`), `401` y `403`
- **AND** `components.securitySchemes.bearerAuth` es `type: http`, `scheme: bearer`, `bearerFormat: JWT`

#### Scenario: Endpoints públicos sin seguridad
- **WHEN** se leen las operaciones `GET /health` y `GET /api/v1/ping`
- **THEN** ninguna declara `security`

#### Scenario: Operaciones de servicios
- **WHEN** se leen las operaciones de `/api/v1/services` en `docs/contracts/openapi.yaml`
- **THEN** `GET` tiene `operationId` `listServices`, exige `bearerAuth` y declara `200` (`items` con `id`, `name`, `created_at`), `401` y `403`
- **AND** `POST` tiene `operationId` `createService`, exige `bearerAuth`, recibe `{name}` y declara `201` (`id`, `name`, `created_at`), `401`, `403` y `422`

#### Scenario: Error de validación declarado como problem+json
- **WHEN** se lee la respuesta `422` de `POST /api/v1/services` en `docs/contracts/openapi.yaml`
- **THEN** su contenido es `application/problem+json` con `title`, `status` y la lista `errors` de `{field, message}`
- **AND** el documento no contiene el esquema `HTTPValidationError` ni ninguna referencia a `#/$defs/`

#### Scenario: Errores 401 y 403 sin cambios
- **WHEN** se compara el esquema de las respuestas `401` y `403` de `GET /api/v1/me` con el del contrato `0.2.0`
- **THEN** es el mismo (`type`, `title`, `status`, `detail`), sin el campo `errors`
