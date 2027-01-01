# Módulo `identity`

Firebase Auth / Identity Platform del proyecto (spec `identity-platform`; design D9 del cambio `auth-database-infra`). Inicio de sesión **solo con email y contraseña** y **sin registro público**: las cuentas las crea el back con el Admin SDK ([ADR 0002](../../../docs/adr/0002-autorizacion-bd-servicio-en-ruta.md)). No contiene valores de entorno: todo llega por variables desde `envs/<entorno>`.

## Recursos

| Recurso | Detalle |
|---|---|
| `google_identity_platform_config.this` | Configuración del proyecto: `sign_in.email { enabled = true, password_required = true }`, `anonymous` y `phone_number` deshabilitados, `allow_duplicate_emails = false`, `client.permissions { disabled_user_signup = true, disabled_user_deletion = true }` y `authorized_domains` = `<site_id>.web.app`, `<site_id>.firebaseapp.com` y, solo con `allow_localhost = true`, `localhost`. |

No habilita otros proveedores (Google, Microsoft, enlace por email). Verificar ID tokens no necesita IAM; administrar usuarios (crear cuentas y enlaces de contraseña) requiere `roles/firebaseauth.admin` para la SA del back, que se concede en `envs/<entorno>`.

### Requisitos y avisos

- La API `identitytoolkit.googleapis.com` se habilita en [`arch/bootstrap/`](../../bootstrap/).
- Identity Platform exige que el proyecto tenga **facturación**. Activarlo es un upgrade del proyecto difícil de revertir; no tiene coste hasta 50 000 usuarios activos al mes ([ADR 0003](../../../docs/adr/0003-acceso-privado-base-de-datos.md)).
- Si Authentication ya se activó desde la consola, la configuración existe y crearla fallaría en el `apply`: se adopta con un bloque `import` a `module.identity.google_identity_platform_config.this` con id `projects/<project_id>/config` en `envs/<entorno>/imports.tf`.

## Entradas

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente, con facturación. |
| `site_id` | `string` | — (obligatoria) | Site de Firebase Hosting del entorno (minúsculas, dígitos y guiones). |
| `allow_localhost` | `bool` | `false` | Autoriza `localhost` (desarrollo local contra el entorno). Solo `dev`. |

## Salidas

| Nombre | Descripción |
|---|---|
| `authorized_domains` | Dominios autorizados para el inicio de sesión. |

## Ejemplo de uso

```hcl
module "identity" {
  source = "../../modules/identity"

  project_id      = "turnix-dev-example"
  site_id         = "turnix-dev-web"
  allow_localhost = true
}
```

## Tests

```bash
terraform -chdir=arch/modules/identity init -backend=false
terraform -chdir=arch/modules/identity validate
terraform -chdir=arch/modules/identity test   # mock_provider, command = plan, sin credenciales
```

- `tests/identity.tftest.hcl`: escenarios *Proveedor de email planificado*, *Alta y borrado por el usuario desactivados en el plan* y *Sin localhost por defecto*; con `allow_localhost = true` aparece `localhost`; `site_id` inválido rechazado.
