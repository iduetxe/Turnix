# Spec Delta

## Purpose

Fija la estructura interna del back por módulos de dominio y garantiza de forma automática, en local, en el hook `pre-commit` y en CI, que todo el código del back la respeta.

## ADDED Requirements

### Requirement: Estructura del back por módulos documentada
`back/AGENTS.md` SHALL definir la estructura que siguen todos los módulos del back: `core/` transversal y un paquete por concepto del glosario con ficheros de nombre fijo, sus capas y las dependencias permitidas. La norma MUST NOT admitir excepciones por módulo.

#### Scenario: Norma completa
- **WHEN** se lee la sección de estructura de `back/AGENTS.md`
- **THEN** describe `core/` (`config.py`, `database.py`, `security.py`, `firebase.py`, `errors.py`, `normalization.py`, `types.py`, `logging.py`) y los ficheros de un módulo (`router.py`, `service.py`, `_repository.py`, `_models.py`, `schemas.py`, `exceptions.py` y los opcionales `domain.py`, `dependencies.py`, `cli.py`)
- **AND** describe la dirección de capas `router` → `service` → (`domain`, `_repository`) → `_models`, que `core` no importa módulos y que un módulo no usa el `_repository` ni los `_models` de otro

#### Scenario: Código existente conforme
- **WHEN** se lista `back/src/turnix_back/`
- **THEN** no existen los paquetes `api/` ni `schemas/` de primer nivel, la configuración está en `core/config.py` y `/health` y `/api/v1/ping` viven en el módulo `health/`
- **AND** `GET /health` y `GET /api/v1/ping` responden igual que antes de la migración

### Requirement: Arquitectura comprobada automáticamente
El back SHALL incluir una configuración de `import-linter` cuya ejecución (`uv run lint-imports` desde `back/`) termina con código distinto de 0 cuando el código viola la estructura: capas de un módulo invertidas, acceso al `_repository` o `_models` de otro módulo, router que accede a datos directamente, `core` que importa un módulo o ciclos entre módulos.

#### Scenario: Código conforme
- **GIVEN** el back de la rama sin violaciones
- **WHEN** se ejecuta `uv run lint-imports` desde `back/`
- **THEN** termina con código 0 y todos los contratos aparecen como `KEPT`

#### Scenario: Acceso al repositorio de otro módulo
- **GIVEN** un fichero de un módulo `health` que importa `turnix_back.users._repository`
- **WHEN** se ejecuta `uv run lint-imports`
- **THEN** termina con código distinto de 0 e indica la importación prohibida

#### Scenario: Router que accede a datos
- **GIVEN** `turnix_back/users/router.py` importando `turnix_back.users._repository` o `turnix_back.core.database`
- **WHEN** se ejecuta `uv run lint-imports`
- **THEN** termina con código distinto de 0

#### Scenario: core importa un módulo
- **GIVEN** un fichero de `turnix_back/core/` que importa `turnix_back.users`
- **WHEN** se ejecuta `uv run lint-imports`
- **THEN** termina con código distinto de 0

### Requirement: Commit rechazado si viola la arquitectura
El hook `pre-commit` versionado SHALL, cuando el commit incluye cambios bajo `back/`, ejecutar la comprobación de arquitectura del back y rechazar el commit si falla. Las comprobaciones existentes del hook (ramas protegidas y contrato OpenAPI) SHALL mantenerse.

#### Scenario: Commit con una violación de arquitectura
- **GIVEN** un cambio preparado en `back/` que hace que `uv run lint-imports` falle
- **WHEN** se ejecuta `git commit` en una rama `feature/*`
- **THEN** el commit se rechaza (código distinto de 0) y el mensaje indica que se ejecute `cd back && uv run lint-imports` para ver las violaciones

#### Scenario: Commit conforme en el back
- **GIVEN** un cambio preparado en `back/` con la arquitectura y el contrato OpenAPI correctos
- **WHEN** se ejecuta `git commit` en una rama `feature/*`
- **THEN** el commit se acepta

#### Scenario: Commit que no toca el back
- **GIVEN** un commit que solo modifica ficheros de `front/` o `docs/guides/`
- **WHEN** se ejecuta `git commit`
- **THEN** el hook no ejecuta la comprobación de arquitectura (ni `uv`) y el commit se acepta
