# Módulo `hosting`

Activa Firebase sobre un proyecto GCP **ya existente** y crea un site de Firebase Hosting (spec `web-hosting`). No contiene valores de entorno: todo llega por variables desde `envs/<entorno>`.

El contenido del site no se gestiona aquí: se publica con la Firebase CLI (`arch/smoke/deploy.sh` o el despliegue del `front`), fuera del estado de Terraform (design D3).

## Recursos

| Recurso | Provider | Detalle |
|---|---|---|
| `google_firebase_project.this` | `google-beta` | Añade Firebase al proyecto. No crea proyectos ni facturación. |
| `google_firebase_hosting_site.this` | `google-beta` | Site de Hosting con el `site_id` recibido. |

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
terraform -chdir=arch/modules/hosting test   # mock_provider, command = plan, sin credenciales
```
