# envs/dev

Raíz de Terraform del entorno `dev`. Instancia:

- el módulo [`hosting`](../../modules/hosting/) para activar Firebase sobre el proyecto GCP existente y crear el site de Firebase Hosting (spec `web-hosting`);
- el módulo [`ci-identity`](../../modules/ci-identity/) (`module.ci_identity`) con la identidad de despliegue sin claves de GitHub Actions: pool `turnix-dev-github`, proveedor `github` restringido al repositorio `github_repository_id` y a `refs/heads/main`, y service accounts `turnix-dev-front-deploy` y `turnix-dev-back-deploy` (spec `continuous-delivery`). Requiere las APIs `iam`, `iamcredentials` y `sts`, que habilita [`arch/bootstrap`](../../bootstrap/) (re-aplicarlo antes);
- el módulo [`registry`](../../modules/registry/) (`module.registry`) con el repositorio Docker `turnix-dev-images` de Artifact Registry, y el módulo [`run-service`](../../modules/run-service/) (`module.back`) con la service account `turnix-dev-back` (sin roles de proyecto) y el servicio Cloud Run `turnix-dev-back`: público (`allUsers` con `roles/run.invoker`, ingress `INGRESS_TRAFFIC_ALL`; la autenticación la hace la aplicación), `CORS_ALLOWED_ORIGINS = "https://<site_id>.web.app,https://<site_id>.firebaseapp.com"`, sonda de vida en `/health`, `min_instance_count = 0`, `max_instance_count = 2` y `deletion_protection = false` (spec `api-deployment`, design D8 del cambio `back-skeleton`). Requiere las APIs `run` y `artifactregistry`, que habilita [`arch/bootstrap`](../../bootstrap/) (re-aplicarlo antes);
- los permisos mínimos de la SA de despliegue del back `turnix-dev-back-deploy` (spec `continuous-delivery`, design D3 del cambio `back-deploy-pipeline`), solo de recurso y ninguno de proyecto: `roles/artifactregistry.writer` sobre el repositorio `turnix-dev-images` (`google_artifact_registry_repository_iam_member.back_deploy_writer`), `roles/run.developer` sobre el servicio `turnix-dev-back` (`google_cloud_run_v2_service_iam_member.back_deploy_developer`) y `roles/iam.serviceAccountUser` sobre la SA de ejecución `turnix-dev-back` (`google_service_account_iam_member.back_deploy_act_as`; `gcloud run services update` despliega la revisión como esa SA). La SA del front no recibe ninguno de estos roles.

## Imagen inicial del back

El primer `apply` crea el servicio con la imagen pública `us-docker.pkg.dev/cloudrun/container/hello`, para no depender de una imagen que todavía no existe en `turnix-dev-images`. Esa imagen no tiene `/health`, pero su servidor responde `200` en cualquier ruta, así que la sonda de vida pasa hasta la primera publicación. Las versiones del back se publican después con [`back/scripts/deploy-back.sh`](../../../back/scripts/deploy-back.sh) (`gcloud run services update`); el módulo ignora los cambios de imagen, `client` y `client_version`, por lo que un `plan` posterior no intenta volver a `hello`.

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

- El primer `plan` mostraba `1 to import, 1 to add, 0 to change, 0 to destroy` (se importa Firebase y se crea el site `turnix-dev-web`). Con `module.ci_identity` y el estado vacío, el plan es `1 to import, 7 to add, 0 to change, 0 to destroy` (site + pool, proveedor, SA, binding `workloadIdentityUser` y 2 roles de proyecto); si el site ya está aplicado, solo las 6 altas de `ci_identity`. Con el back (cambio `back-skeleton`) y el estado vacío, el plan es `1 to import, 11 to add, 0 to change, 0 to destroy` (las 7 anteriores + repositorio de imágenes, SA del back, servicio Cloud Run y binding `allUsers`); con lo anterior ya aplicado, solo esas 4 altas. Con el despliegue del back (cambio `back-deploy-pipeline`) y el estado vacío, el plan es `1 to import, 16 to add, 0 to change, 0 to destroy` (las 11 anteriores + SA `turnix-dev-back-deploy`, su binding `workloadIdentityUser` y los 3 bindings de recurso); con lo anterior ya aplicado, solo esas 5 altas.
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
| `back_url` | URL `*.run.app` del back: `VITE_API_BASE_URL` al publicar el front y variable `BACK_API_URL` del entorno `dev` de GitHub. |
| `back_image_repository` | Prefijo de las imágenes (`<region>-docker.pkg.dev/<proyecto>/turnix-dev-images`). |
| `back_deploy_service_account_email` | Service account de despliegue del back que suplanta el pipeline del back. |
| `region` | Región de Google Cloud del entorno. |

### Salidas → variables del entorno `dev` de GitHub

El workflow de despliegue lee sus identificadores de variables (no secretos) del entorno `dev` de GitHub. Tras el `apply` (lo hace el humano), se copian desde `terraform output`:

| Variable de GitHub (entorno `dev`) | Origen |
|---|---|
| `GCP_PROJECT_ID` | `project_id` de `terraform.tfvars` |
| `FIREBASE_SITE_ID` | `terraform output -raw site_id` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `terraform output -raw workload_identity_provider` |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | `terraform output -raw deploy_service_account_email` |
| `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` | `terraform output -raw back_deploy_service_account_email` (la usa el despliegue del back) |
| `GCP_REGION` | `terraform output -raw region` (la usa el despliegue del back) |
| `BACK_API_URL` | `terraform output -raw back_url` (crearla tras el primer despliegue del back y antes del siguiente merge en `main`: sin ella `deploy-front.yml` falla antes de autenticarse) |

```bash
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --env dev --body "$(terraform output -raw workload_identity_provider)"
gh variable set GCP_DEPLOY_SERVICE_ACCOUNT --env dev --body "$(terraform output -raw deploy_service_account_email)"
gh variable set GCP_BACK_DEPLOY_SERVICE_ACCOUNT --env dev --body "$(terraform output -raw back_deploy_service_account_email)"
gh variable set GCP_REGION --env dev --body "$(terraform output -raw region)"
gh variable set FIREBASE_SITE_ID --env dev --body "$(terraform output -raw site_id)"
gh variable set GCP_PROJECT_ID --env dev --body "<project_id>"
gh variable set BACK_API_URL --env dev --body "$(terraform output -raw back_url)"
```

El pool de Workload Identity queda 30 días en *soft delete* si se destruye y su id no se puede reutilizar: no destruir `module.ci_identity` salvo necesidad (ver el README del módulo).

## Uso

Orden con el back: **1)** re-aplicar [`arch/bootstrap`](../../bootstrap/) (APIs `run` y `artifactregistry`); **2)** `plan` + `apply` de este entorno (crea registry, SA y servicio con la imagen `hello`); **3)** publicar el back con [`back/scripts/deploy-back.sh`](../../../back/scripts/deploy-back.sh) (ver [`arch/README.md`](../../README.md)).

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
bash arch/envs/dev/tests/import_test.sh   # el plan importa Firebase en lugar de crearlo y configura ci_identity, el back y los permisos de su despliegue
```

Los mock providers no pueden importar: los tests simulan el recurso importado con `override_resource`. Como las aserciones de `terraform test` no ven la acción planificada (crear/importar), `tests/import_test.sh` la comprueba en la salida `-verbose` de `tests/import.tftest.hcl`. El mismo script comprueba también ahí las entradas de `module.ci_identity` (pool `turnix-dev-github`, SAs `turnix-dev-front-deploy` y `turnix-dev-back-deploy`, binding `workloadIdentityUser` de la SA del back y `attribute_condition` con el `repository_id` de la variable y `refs/heads/main`), y la configuración interna del back (repositorio `turnix-dev-images` `DOCKER`, SA y servicio `turnix-dev-back`, ingress, `CORS_ALLOWED_ORIGINS`, sonda en `/health`, escalado, `deletion_protection`, binding `allUsers`/`roles/run.invoker` y ausencia de `roles/owner`/`roles/editor`), los tres bindings de recurso de la SA de despliegue del back y el recuento `1 to import, 16 to add, 0 to change, 0 to destroy`, que las aserciones de `terraform test` no pueden ver dentro del módulo; `tests/dev.tftest.hcl` comprueba las salidas (incluidas `back_url`, `back_image_repository`, `back_deploy_service_account_email` y `region`), las de los módulos y los roles, recursos y miembro de los tres bindings de la SA de despliegue del back (ninguno para la SA del front).

`.terraform.lock.hcl` se versiona para fijar las versiones exactas de `google` y `google-beta`.
