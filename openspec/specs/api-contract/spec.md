# api-contract Specification

## Purpose

Garantiza que el contrato OpenAPI del back, versionado en `docs/contracts/openapi.yaml`, es siempre el que genera el propio back y que ningún commit puede dejarlo desactualizado.

## Requirements

### Requirement: Contrato OpenAPI versionado
El repositorio SHALL contener `docs/contracts/openapi.yaml` (OpenAPI 3.1, `info.version` `0.1.0`) que describe `GET /health` y `GET /api/v1/ping` con sus esquemas de respuesta, y que es válido según un linter de OpenAPI.

#### Scenario: Contrato presente y válido
- **WHEN** se ejecuta `npx @redocly/cli lint docs/contracts/openapi.yaml`
- **THEN** termina sin errores
- **AND** el documento declara `openapi: 3.1.0` y las rutas `/health` y `/api/v1/ping` con respuesta `200`

### Requirement: Regeneración reproducible del contrato
El back SHALL ofrecer un comando que escribe el OpenAPI generado desde la aplicación en `docs/contracts/openapi.yaml` y un modo `--check` que no escribe nada y termina con código distinto de 0 si el fichero versionado difiere del generado. La salida SHALL ser determinista.

#### Scenario: Regenerar el contrato
- **WHEN** se ejecuta desde `back/` el comando de exportación sin `--check`
- **THEN** `docs/contracts/openapi.yaml` queda con el contenido generado y una segunda ejecución no produce cambios (`git diff --exit-code docs/contracts/openapi.yaml`)

#### Scenario: Comprobación en verde
- **GIVEN** `docs/contracts/openapi.yaml` regenerado
- **WHEN** se ejecuta el comando con `--check`
- **THEN** termina con código 0

#### Scenario: Comprobación con contrato desactualizado
- **GIVEN** un endpoint del back modificado (p. ej. un campo nuevo en la respuesta de ping) sin regenerar el contrato
- **WHEN** se ejecuta el comando con `--check`
- **THEN** termina con código distinto de 0 y su mensaje indica el comando para regenerarlo

#### Scenario: Contrato inexistente
- **GIVEN** `docs/contracts/openapi.yaml` no existe
- **WHEN** se ejecuta el comando con `--check`
- **THEN** termina con código distinto de 0 y su mensaje indica el comando para generarlo

### Requirement: Commit rechazado con el contrato desactualizado
El hook `pre-commit` versionado SHALL, cuando el commit incluye cambios bajo `back/` o en `docs/contracts/openapi.yaml`, ejecutar la comprobación del contrato y rechazar el commit si falla, con un mensaje que explique cómo regenerarlo.

#### Scenario: Endpoint modificado sin regenerar
- **GIVEN** un cambio preparado en `back/` que altera la respuesta de `/api/v1/ping` y `docs/contracts/openapi.yaml` sin regenerar
- **WHEN** se ejecuta `git commit`
- **THEN** el commit se rechaza (código distinto de 0) y el mensaje incluye el comando de regeneración

#### Scenario: Endpoint modificado y contrato regenerado
- **GIVEN** el mismo cambio en `back/` con `docs/contracts/openapi.yaml` regenerado y preparado
- **WHEN** se ejecuta `git commit` en una rama `feature/*`
- **THEN** el commit se acepta

#### Scenario: Commit que no toca el back
- **GIVEN** un commit que solo modifica ficheros de `front/` o `docs/guides/`
- **WHEN** se ejecuta `git commit`
- **THEN** el hook no ejecuta la comprobación del contrato (ni `uv`) y el commit se acepta

#### Scenario: Herramienta no disponible
- **GIVEN** un commit que toca `back/` en una máquina sin `uv` en el `PATH`
- **WHEN** se ejecuta `git commit`
- **THEN** el commit se rechaza y el mensaje indica que hace falta `uv` para comprobar el contrato

#### Scenario: Se mantiene la protección de ramas
- **GIVEN** la rama actual es `main` o `develop`
- **WHEN** se ejecuta `git commit`
- **THEN** el commit se rechaza como hasta ahora, toque o no `back/`
