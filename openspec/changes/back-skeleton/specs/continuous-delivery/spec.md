# Spec Delta

## ADDED Requirements

### Requirement: Comprobaciones del back en cada Pull Request
Toda Pull Request contra `develop` o `main` SHALL ejecutar las comprobaciones del back (`ruff check`, `ruff format --check`, `mypy --strict`, `pytest` y la comprobación de que `docs/contracts/openapi.yaml` coincide con el generado) y MUST NOT publicar nada.

#### Scenario: PR con el back en verde
- **GIVEN** una PR contra `develop` cuyo back pasa lint, tipos, tests y la comprobación del contrato
- **WHEN** se abre o se actualiza la PR
- **THEN** el check del back termina en éxito y no se invoca ningún despliegue

#### Scenario: PR con el contrato desactualizado
- **GIVEN** una PR contra `develop` que modifica la respuesta de `/api/v1/ping` sin regenerar `docs/contracts/openapi.yaml` (p. ej. commit hecho sin el hook activo)
- **WHEN** se ejecuta el check del back
- **THEN** el check termina en fallo en el paso de comprobación del contrato

#### Scenario: PR con un test del back roto
- **GIVEN** una PR contra `develop` en la que un test de `uv run pytest` falla
- **WHEN** se ejecuta el check del back
- **THEN** el check termina en fallo indicando el paso de tests

## MODIFIED Requirements

### Requirement: Configuración del entorno fuera del código
Los identificadores del entorno de despliegue (proyecto, site, proveedor de identidad, service account y URL del API del back) SHALL leerse de variables del entorno `dev` de GitHub y MUST NOT estar codificados en los workflows.

#### Scenario: Variable ausente
- **GIVEN** el entorno `dev` de GitHub sin la variable del proyecto
- **WHEN** se ejecuta el job de despliegue
- **THEN** el job termina en fallo antes de autenticarse indicando la variable que falta

#### Scenario: URL del API ausente
- **GIVEN** el entorno `dev` de GitHub sin la variable `BACK_API_URL`
- **WHEN** se ejecuta el job de despliegue del front
- **THEN** el job termina en fallo antes de autenticarse indicando `BACK_API_URL`

#### Scenario: URL del API pasada al build
- **GIVEN** el entorno `dev` de GitHub con `BACK_API_URL=https://turnix-dev-back-abc123-no.a.run.app`
- **WHEN** se ejecuta el paso de publicación del front
- **THEN** `front/scripts/deploy.sh` se ejecuta con `VITE_API_BASE_URL` igual a ese valor
