# envs/dev

Raíz de Terraform del entorno `dev`. Instancia el módulo [`hosting`](../../modules/hosting/) para activar Firebase sobre el proyecto GCP existente y crear el site de Firebase Hosting (spec `web-hosting`).

## Estado remoto

Backend `gcs` con configuración parcial: el prefijo `envs/dev` está en `backend.tf` y el bucket (creado por [`arch/bootstrap`](../../bootstrap/)) se pasa con `backend.hcl`, que **no** se versiona. Plantilla: `backend.hcl.example`.

## Import de Firebase ya activo (`imports.tf`)

Firebase ya está activo en el proyecto de `dev` (se activó desde la consola de Firebase), así que crear `google_firebase_project` fallaría con "already exists". `imports.tf` declara un bloque `import` que adopta el proyecto Firebase existente en el estado en lugar de crearlo (design D7):

```hcl
import {
  to = module.hosting.google_firebase_project.this
  id = "projects/${var.project_id}"
}
```

- El primer `plan` muestra `1 to import, 1 to add, 0 to change, 0 to destroy` (se importa Firebase y se crea el site `turnix-dev-web`).
- Es idempotente: tras el primer apply el recurso ya está en el estado y el bloque no hace nada.
- Vive en el entorno, no en el módulo `hosting`, que sigue siendo genérico. El site por defecto que crea la consola (`<project_id>`) no se gestiona.
- Sustituye a un `terraform import` manual, que sería un paso fácil de olvidar.

## Variables

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente de dev. |
| `region` | `string` | `europe-southwest1` | Región por defecto; debe ser una región de un país de la UE: `europe-southwest1`, `europe-west1`, `europe-west3`, `europe-west4`, `europe-west8`, `europe-west9`, `europe-west10`, `europe-west12`, `europe-north1` o `europe-central2` (se rechazan, p. ej., `europe-west2` Londres y `europe-west6` Zúrich). |
| `site_id` | `string` | `turnix-dev-web` | Site de Firebase Hosting; sobrescribible si está ocupado globalmente. |

Los valores reales van en `terraform.tfvars` (no versionado). Plantilla: `terraform.tfvars.example`.

## Salidas

| Nombre | Descripción |
|---|---|
| `site_id` | Identificador del site (segundo argumento de `front/scripts/deploy.sh`). |
| `default_url` | URL por defecto del site. |

## Uso

```bash
cd arch/envs/dev
cp backend.hcl.example backend.hcl             # bucket del bootstrap
cp terraform.tfvars.example terraform.tfvars   # project_id real
terraform init -backend-config=backend.hcl
terraform plan -out=tfplan
terraform apply tfplan                         # solo con aprobación explícita del humano
```

Los providers usan `user_project_override = true` y `billing_project = project_id`: `google_firebase_project` necesita un *quota project* con credenciales ADC de usuario.

## Verificación sin credenciales

```bash
terraform -chdir=arch/envs/dev init -backend=false
terraform -chdir=arch/envs/dev validate
terraform -chdir=arch/envs/dev test     # mock_provider, command = plan
bash arch/envs/dev/tests/import_test.sh   # el plan importa Firebase en lugar de crearlo
```

Los mock providers no pueden importar: los tests simulan el recurso importado con `override_resource`. Como las aserciones de `terraform test` no ven la acción planificada (crear/importar), `tests/import_test.sh` la comprueba en la salida `-verbose` de `tests/import.tftest.hcl`.

`.terraform.lock.hcl` se versiona para fijar las versiones exactas de `google` y `google-beta`.
