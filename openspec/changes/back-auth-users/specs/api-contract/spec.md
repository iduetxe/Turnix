# Spec Delta

## MODIFIED Requirements

### Requirement: Contrato OpenAPI versionado
El repositorio SHALL contener `docs/contracts/openapi.yaml` (OpenAPI 3.1, `info.version` `0.2.0`) que describe `GET /health`, `GET /api/v1/ping` y `GET /api/v1/me` con sus esquemas de respuesta, y que es válido según un linter de OpenAPI. `GET /api/v1/me` SHALL declarar `operationId` `getMe`, el esquema de seguridad `bearerAuth` (HTTP bearer, `bearerFormat: JWT`) y las respuestas `200`, `401` y `403`. `GET /health` y `GET /api/v1/ping` MUST NOT exigir seguridad.

#### Scenario: Contrato presente y válido
- **WHEN** se ejecuta `npx @redocly/cli lint docs/contracts/openapi.yaml`
- **THEN** termina sin errores
- **AND** el documento declara `openapi: 3.1.0` y las rutas `/health`, `/api/v1/ping` y `/api/v1/me` con respuesta `200`

#### Scenario: Seguridad de GET /api/v1/me
- **WHEN** se lee la operación `GET /api/v1/me` en `docs/contracts/openapi.yaml`
- **THEN** su `operationId` es `getMe`, exige `bearerAuth` y declara las respuestas `200` (`name`, `email`, `is_super_admin`), `401` y `403`
- **AND** `components.securitySchemes.bearerAuth` es `type: http`, `scheme: bearer`, `bearerFormat: JWT`

#### Scenario: Endpoints públicos sin seguridad
- **WHEN** se leen las operaciones `GET /health` y `GET /api/v1/ping`
- **THEN** ninguna declara `security`
