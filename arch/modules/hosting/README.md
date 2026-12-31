# Módulo `hosting`

Activa Firebase sobre un proyecto GCP **ya existente**, crea un site de Firebase Hosting (spec `web-hosting`) y registra la app web de Firebase del front, cuya configuración pública (API key web y `authDomain`) expone como salidas para el build (spec `identity-platform`, design D11 de `front-auth`). No contiene valores de entorno: todo llega por variables desde `envs/<entorno>`.

El contenido del site no se gestiona aquí: se publica con la Firebase CLI (`front/scripts/deploy.sh`), fuera del estado de Terraform (design D3).

## Recursos

| Recurso | Provider | Detalle |
|---|---|---|
| `google_firebase_project.this` | `google-beta` | Añade Firebase al proyecto. No crea proyectos ni facturación. |
| `google_firebase_hosting_site.this` | `google-beta` | Site de Hosting con el `site_id` recibido. |
| `google_firebase_web_app.this` | `google-beta` | App web de Firebase del front con `display_name = site_id`. `deletion_policy = "ABANDON"`: si el recurso se destruye, la app y su API key siguen existiendo en Firebase. |
| `data.google_firebase_web_app_config.this` | `google-beta` | Lee la configuración pública de la app web (API key y `authDomain`). |

Estos recursos no admiten etiquetas. Las APIs `firebase` y `firebasehosting` se habilitan en `arch/bootstrap/`, no en el módulo.

## Entradas

| Nombre | Tipo | Obligatoria | Descripción |
|---|---|---|---|
| `project_id` | `string` | sí | ID del proyecto GCP existente sobre el que se activa Firebase. |
| `site_id` | `string` | sí | Identificador global del site; solo minúsculas, dígitos y guiones (`^[a-z0-9-]+$`). |

## Salidas

| Nombre | Descripción |
|---|---|
| `site_id` | Identificador del site de Firebase Hosting. |
| `default_url` | URL por defecto del site (`https://<site_id>.web.app`). |
| `web_app_id` | Identificador de la app web de Firebase del front. |
| `firebase_api_key` | API key web de Firebase (`sensitive = true`). Es un identificador público que va en el bundle del front; se marca `sensitive` solo para no imprimirla en planes ni registros. |
| `firebase_auth_domain` | `authDomain` de Firebase Auth de la app web (p. ej. `<proyecto>.firebaseapp.com`). |

## Ejemplo de uso

```hcl
module "hosting" {
  source = "../../modules/hosting"

  providers = {
    google-beta = google-beta
  }

  project_id = "turnix-dev-example"
  site_id    = "turnix-dev-web"
}
```

El provider `google-beta` lo configura la raíz que instancia el módulo (con `user_project_override = true`, que `google_firebase_project` necesita con credenciales de usuario ADC).

## Tests

```bash
terraform -chdir=arch/modules/hosting init -backend=false
terraform -chdir=arch/modules/hosting test   # mock_provider, sin credenciales
```

`tests/site.tftest.hcl` comprueba el site y la app web con `command = plan`. La lectura de `google_firebase_web_app_config` depende de una app por crear y Terraform la aplaza al apply, así que las salidas de la app web se comprueban en un run con `command = apply` contra un segundo proveedor simulado (`google-beta.apply`): no usa credenciales ni crea recursos reales.
