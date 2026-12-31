# identity-platform Specification

## Purpose

Configurar Firebase Auth / Identity Platform de cada entorno para que los usuarios inicien sesión con email y contraseña, sin que nadie pueda registrarse por su cuenta (las cuentas las crea solo el back, ADR 0002).

## Requirements

### Requirement: Inicio de sesión con email y contraseña
La infraestructura de cada entorno SHALL configurar Firebase Auth / Identity Platform con el proveedor de email y contraseña habilitado y la contraseña obligatoria. No SHALL habilitar otros proveedores (Google, Microsoft, anónimo, enlace por email).

#### Scenario: Proveedor de email planificado
- **GIVEN** `envs/dev` con `project_id = "turnix-dev-example"`
- **WHEN** se ejecuta `terraform test` del módulo `identity` (proveedor simulado, `command = plan`)
- **THEN** se planifica una configuración de Identity Platform con el inicio de sesión por email habilitado y `password_required = true`
- **AND** el inicio de sesión anónimo y por número de teléfono están deshabilitados

### Requirement: Registro público desactivado
La configuración SHALL impedir que un usuario final cree o borre su propia cuenta: solo las credenciales administrativas (Admin SDK del back) SHALL poder crear cuentas.

#### Scenario: Alta y borrado por el usuario desactivados en el plan
- **WHEN** se ejecuta `terraform test` del módulo `identity`
- **THEN** la configuración planificada tiene `client.permissions.disabled_user_signup = true` y `client.permissions.disabled_user_deletion = true`

#### Scenario: Alta directa contra Firebase rechazada
- **GIVEN** la infraestructura de `dev` aplicada por el humano
- **WHEN** alguien llama a `accounts:signUp` de Identity Toolkit con la API key web del proyecto, un email `prueba@example.com` y una contraseña
- **THEN** Firebase rechaza la operación (error `ADMIN_ONLY_OPERATION`) y no se crea ninguna cuenta

### Requirement: Dominios autorizados del front
Los dominios autorizados SHALL ser los del site de Firebase Hosting del entorno (`<site_id>.web.app` y `<site_id>.firebaseapp.com`), derivados del mismo `site_id` que el despliegue del front, más `localhost` solo cuando el entorno lo pida explícitamente (desarrollo local contra `dev`).

#### Scenario: Dominios de dev
- **GIVEN** `site_id = "turnix-dev-web"` y `envs/dev` con `localhost` permitido
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** los dominios autorizados son exactamente `turnix-dev-web.web.app`, `turnix-dev-web.firebaseapp.com` y `localhost`

#### Scenario: Sin localhost por defecto
- **GIVEN** el módulo `identity` instanciado sin pedir `localhost`
- **WHEN** se ejecuta su `terraform test`
- **THEN** `localhost` no figura entre los dominios autorizados

### Requirement: Configuración existente importada
Si el proyecto ya tiene Firebase Auth / Identity Platform activado, Terraform SHALL adoptar esa configuración mediante un bloque `import` en lugar de intentar crearla de nuevo; el plan de `dev` no SHALL contener una creación de la configuración que fallaría en el apply.

#### Scenario: Estado comprobado antes de pedir el apply
- **GIVEN** el proyecto de `dev`
- **WHEN** el agente de `arch` consulta en solo lectura la configuración de Identity Platform del proyecto
- **THEN** si existe, `envs/dev/imports.tf` contiene el `import` de `projects/<project_id>/config` y el plan muestra `1 to import` para ella; si no existe, el plan la crea
- **AND** el resultado de la comprobación queda en el informe del agente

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
