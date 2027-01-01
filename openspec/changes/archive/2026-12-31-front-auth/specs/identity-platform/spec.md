# Spec Delta

## ADDED Requirements

### Requirement: App web de Firebase del entorno
La infraestructura de cada entorno SHALL registrar una app web de Firebase para el front y exponer como salidas su API key web y su `authDomain`, que son los valores públicos que el build del front necesita para iniciar sesión.

#### Scenario: App web planificada
- **GIVEN** `envs/dev` con `project_id = "turnix-dev-example"` y `site_id = "turnix-dev-web"`
- **WHEN** se ejecuta `terraform test` del módulo `hosting` (proveedor simulado, `command = plan`)
- **THEN** se planifica una app web de Firebase con nombre visible `turnix-dev-web` en el proyecto `turnix-dev-example`

#### Scenario: Salidas para el build del front
- **WHEN** se revisan las salidas de `envs/dev`
- **THEN** existen `firebase_api_key` (marcada `sensitive` para no imprimirla en los registros) y `firebase_auth_domain`, y su descripción indica que son los valores de las variables `FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN` del entorno `dev` de GitHub

#### Scenario: Sin apply desde los agentes
- **WHEN** se verifica el cambio en `arch/`
- **THEN** solo se ejecutan `terraform fmt -check`, `validate`, `test` y `plan`; el `apply` que crea la app web lo ejecuta el humano
