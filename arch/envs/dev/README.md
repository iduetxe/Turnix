# envs/dev

Raíz de Terraform del entorno `dev`. Instancia:

- el módulo [`hosting`](../../modules/hosting/) para activar Firebase sobre el proyecto GCP existente y crear el site de Firebase Hosting (spec `web-hosting`);
- el módulo [`ci-identity`](../../modules/ci-identity/) (`module.ci_identity`) con la identidad de despliegue sin claves de GitHub Actions: pool `turnix-dev-github`, proveedor `github` restringido al repositorio `github_repository_id` y a `refs/heads/main`, y service account `turnix-dev-front-deploy` (spec `continuous-delivery`). Requiere las APIs `iam`, `iamcredentials` y `sts`, que habilita [`arch/bootstrap`](../../bootstrap/) (re-aplicarlo antes).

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

- El primer `plan` mostraba `1 to import, 1 to add, 0 to change, 0 to destroy` (se importa Firebase y se crea el site `turnix-dev-web`). Con `module.ci_identity` y el estado vacío, el plan es `1 to import, 7 to add, 0 to change, 0 to destroy` (site + pool, proveedor, SA, binding `workloadIdentityUser` y 2 roles de proyecto); si el site ya está aplicado, solo las 6 altas de `ci_identity`.
- Es idempotente: tras el primer apply el recurso ya está en el estado y el bloque no hace nada.
- Vive en el entorno, no en el módulo `hosting`, que sigue siendo genérico. El site por defecto que crea la consola (`<project_id>`) no se gestiona.
- Sustituye a un `terraform import` manual, que sería un paso fácil de olvidar.

## Variables

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente de dev. |
| `region` | `string` | `europe-southwest1` | Región por defecto; debe ser una región de un país de la UE: `europe-southwest1`, `europe-west1`, `europe-west3`, `europe-west4`, `europe-west8`, `europe-west9`, `europe-west10`, `europe-west12`, `europe-north1` o `europe-central2` (se rechazan, p. ej., `europe-west2` Londres y `europe-west6` Zúrich). |
| `site_id` | `string` | `turnix-dev-web` | Site de Firebase Hosting; sobrescribible si está ocupado globalmente. |
| `github_repository_id` | `string` | — (obligatoria) | Id numérico del repositorio de GitHub autorizado a desplegar (`gh api repos/<owner>/<repo> --jq .id`); se rechaza `owner/repo`. |

Los valores reales van en `terraform.tfvars` (no versionado). Plantilla: `terraform.tfvars.example`.

## Salidas

| Nombre | Descripción |
|---|---|
| `site_id` | Identificador del site (segundo argumento de `front/scripts/deploy.sh`). |
| `default_url` | URL por defecto del site. |
| `workload_identity_provider` | Proveedor de Workload Identity (nombre completo) para `google-github-actions/auth`. |
| `deploy_service_account_email` | Service account de despliegue del front que suplanta el pipeline. |

### Salidas → variables del entorno `dev` de GitHub

El workflow de despliegue lee sus identificadores de variables (no secretos) del entorno `dev` de GitHub. Tras el `apply` (lo hace el humano), se copian desde `terraform output`:

| Variable de GitHub (entorno `dev`) | Origen |
|---|---|
| `GCP_PROJECT_ID` | `project_id` de `terraform.tfvars` |
| `FIREBASE_SITE_ID` | `terraform output -raw site_id` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `terraform output -raw workload_identity_provider` |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | `terraform output -raw deploy_service_account_email` |

```bash
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --env dev --body "$(terraform output -raw workload_identity_provider)"
gh variable set GCP_DEPLOY_SERVICE_ACCOUNT --env dev --body "$(terraform output -raw deploy_service_account_email)"
gh variable set FIREBASE_SITE_ID --env dev --body "$(terraform output -raw site_id)"
gh variable set GCP_PROJECT_ID --env dev --body "<project_id>"
```

El pool de Workload Identity queda 30 días en *soft delete* si se destruye y su id no se puede reutilizar: no destruir `module.ci_identity` salvo necesidad (ver el README del módulo).

## Uso

```bash
cd arch/envs/dev
cp backend.hcl.example backend.hcl             # bucket del bootstrap
cp terraform.tfvars.example terraform.tfvars   # project_id y github_repository_id reales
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
bash arch/envs/dev/tests/import_test.sh   # el plan importa Firebase en lugar de crearlo y configura ci_identity
```

Los mock providers no pueden importar: los tests simulan el recurso importado con `override_resource`. Como las aserciones de `terraform test` no ven la acción planificada (crear/importar), `tests/import_test.sh` la comprueba en la salida `-verbose` de `tests/import.tftest.hcl`. El mismo script comprueba también ahí las entradas de `module.ci_identity` (pool `turnix-dev-github`, SA `turnix-dev-front-deploy` y `attribute_condition` con el `repository_id` de la variable y `refs/heads/main`), que las aserciones de `terraform test` no pueden ver dentro del módulo; `tests/dev.tftest.hcl` comprueba las salidas.

`.terraform.lock.hcl` se versiona para fijar las versiones exactas de `google` y `google-beta`.
