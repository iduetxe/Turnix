# Spec Delta

## MODIFIED Requirements

### Requirement: Comprobaciones del back en cada Pull Request
Toda Pull Request contra `develop` o `main` SHALL ejecutar las comprobaciones del back (`ruff check`, `ruff format --check`, `mypy --strict`, la comprobación de arquitectura `lint-imports`, `pytest` y la comprobación de que `docs/contracts/openapi.yaml` coincide con el generado) y MUST NOT publicar nada.

#### Scenario: PR con el back en verde
- **GIVEN** una PR contra `develop` cuyo back pasa lint, tipos, arquitectura, tests y la comprobación del contrato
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

#### Scenario: PR que viola la arquitectura del back
- **GIVEN** una PR contra `develop` en la que `uv run lint-imports` falla (p. ej. commit hecho sin el hook activo)
- **WHEN** se ejecuta el check del back
- **THEN** el check termina en fallo en el paso de arquitectura
