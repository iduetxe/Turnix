# envs/dev

Raíz de Terraform del entorno `dev`. Instancia:

- el módulo [`hosting`](../../modules/hosting/) para activar Firebase sobre el proyecto GCP existente, crear el site de Firebase Hosting (spec `web-hosting`) y registrar la app web de Firebase del front (`turnix-dev-web`, `deletion_policy = "ABANDON"`), cuya API key web y `authDomain` se exponen como salidas para el build del front (spec `identity-platform`, design D11 del cambio `front-auth`);
- el módulo [`ci-identity`](../../modules/ci-identity/) (`module.ci_identity`) con la identidad de despliegue sin claves de GitHub Actions: pool `turnix-dev-github`, proveedor `github` restringido al repositorio `github_repository_id` y a `refs/heads/main`, y service accounts `turnix-dev-front-deploy` y `turnix-dev-back-deploy` (spec `continuous-delivery`). Requiere las APIs `iam`, `iamcredentials` y `sts`, que habilita [`arch/bootstrap`](../../bootstrap/) (re-aplicarlo antes);
- el módulo [`registry`](../../modules/registry/) (`module.registry`) con el repositorio Docker `turnix-dev-images` de Artifact Registry, y el módulo [`run-service`](../../modules/run-service/) (`module.back`) con la service account `turnix-dev-back` y el servicio Cloud Run `turnix-dev-back`: público (`allUsers` con `roles/run.invoker`, ingress `INGRESS_TRAFFIC_ALL`; la autenticación la hace la aplicación), `CORS_ALLOWED_ORIGINS = "https://<site_id>.web.app,https://<site_id>.firebaseapp.com"`, sonda de vida en `/health`, `min_instance_count = 0`, `max_instance_count = 2` y `deletion_protection = false` (spec `api-deployment`, design D8 del cambio `back-skeleton`). Con `auth-database-infra` recibe además `DB_INSTANCE_CONNECTION_NAME`, `DB_NAME` y `DB_USER` en claro (sin `DB_PASSWORD` ni secretos) y sale a la VPC con Direct VPC egress (`vpc_egress`: red `turnix-dev-vpc`, subred `turnix-dev-run`, `PRIVATE_RANGES_ONLY`); la configuración común del servicio y del job está en `local.back_env` y `local.back_vpc_egress`. Requiere las APIs `run` y `artifactregistry`, que habilita [`arch/bootstrap`](../../bootstrap/) (re-aplicarlo antes);
- los permisos mínimos de la SA de despliegue del back `turnix-dev-back-deploy` (spec `continuous-delivery`, design D3 del cambio `back-deploy-pipeline`), solo de recurso y ninguno de proyecto: `roles/artifactregistry.writer` sobre el repositorio `turnix-dev-images` (`google_artifact_registry_repository_iam_member.back_deploy_writer`), `roles/run.developer` sobre el servicio `turnix-dev-back` (`google_cloud_run_v2_service_iam_member.back_deploy_developer`) y `roles/iam.serviceAccountUser` sobre la SA de ejecución `turnix-dev-back` (`google_service_account_iam_member.back_deploy_act_as`; `gcloud run services update` despliega la revisión como esa SA). La SA del front no recibe ninguno de estos roles.

Autenticación y base de datos (cambio `auth-database-infra`, [ADR 0003](../../../docs/adr/0003-acceso-privado-base-de-datos.md)):

- el módulo [`identity`](../../modules/identity/) (`module.identity`): Firebase Auth / Identity Platform con email y contraseña, alta y borrado por el usuario desactivados y dominios autorizados `<site_id>.web.app`, `<site_id>.firebaseapp.com` y `localhost` (`allow_localhost = true` en dev) (spec `identity-platform`);
- el módulo [`network`](../../modules/network/) (`module.network`): VPC `turnix-dev-vpc`, subred `turnix-dev-run` (`network_run_subnet_cidr`, `10.10.0.0/26`) y acceso privado a servicios (`network_private_service_cidr`, `10.20.0.0/20`);
- el módulo [`database`](../../modules/database/) (`module.database`): Cloud SQL `turnix-dev-db` (PostgreSQL 17, solo IP privada, `ENCRYPTED_ONLY`, backups, `deletion_protection = true` también en dev, tier `db_tier` y PITR `db_pitr_enabled`), base de datos `turnix`, usuario IAM `CLOUD_IAM_SERVICE_ACCOUNT` de la SA del back (`turnix-dev-back@<proyecto>.iam`) y un usuario `CLOUD_IAM_USER` por email de `db_studio_users`; ningún usuario con contraseña ni ningún secreto (spec `database-infrastructure`);
- el módulo [`run-job`](../../modules/run-job/) (`module.back_admin`): job `turnix-dev-back-admin` con la SA, la red y las variables del back, `max_retries = 0` y sin bindings de invocación;
- `google_project_iam_member.back`: exactamente `roles/cloudsql.client`, `roles/cloudsql.instanceUser` y `roles/firebaseauth.admin` para la SA `turnix-dev-back` (ninguna otra SA recibe acceso a Cloud SQL);
- `google_project_iam_member.db_studio`: `roles/cloudsql.studioUser` y `roles/cloudsql.instanceUser` para cada email de `db_studio_users` (ninguno por defecto).

Requiere las APIs `identitytoolkit`, `sqladmin`, `servicenetworking` y `compute`, que habilita [`arch/bootstrap`](../../bootstrap/) (re-aplicarlo antes). Identity Platform exige facturación en el proyecto.

### Pasos manuales tras el `apply`

Terraform no concede privilegios SQL. Una sola vez tras el primer `apply`, el humano, desde Cloud SQL Studio y como usuario `postgres` (contraseña fijada con `gcloud sql users set-password postgres --instance=turnix-dev-db --prompt-for-password` y no guardada en ningún sitio versionado):

- da la propiedad de la base de datos al back: `ALTER DATABASE turnix OWNER TO "turnix-dev-back@<proyecto>.iam";`
- da lectura a cada persona: `GRANT pg_read_all_data TO "<email>";`

Después comprueba que el registro público está desactivado (`accounts:signUp` → `ADMIN_ONLY_OPERATION`), que Cloud SQL Studio funciona con su usuario IAM (`SELECT 1`) y actualiza la imagen del job con `gcloud run jobs update turnix-dev-back-admin --image=<imagen del back> --region=<región>`. Procedimiento completo en [`docs/guides/deploy-dev.md`](../../../docs/guides/deploy-dev.md) (§4.4) y uso del job en [`docs/guides/first-superadmin.md`](../../../docs/guides/first-superadmin.md).

`google_sql_user` admite `database_roles`, pero solo asigna pertenencia a roles: no transfiere la propiedad de la base de datos (haría falta `cloudsqlsuperuser`, que excede el mínimo privilegio), así que el paso manual se mantiene (design D5).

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

- El primer `plan` mostraba `1 to import, 1 to add, 0 to change, 0 to destroy` (se importa Firebase y se crea el site `turnix-dev-web`). Con `module.ci_identity` y el estado vacío, el plan es `1 to import, 7 to add, 0 to change, 0 to destroy` (site + pool, proveedor, SA, binding `workloadIdentityUser` y 2 roles de proyecto); si el site ya está aplicado, solo las 6 altas de `ci_identity`. Con el back (cambio `back-skeleton`) y el estado vacío, el plan es `1 to import, 11 to add, 0 to change, 0 to destroy` (las 7 anteriores + repositorio de imágenes, SA del back, servicio Cloud Run y binding `allUsers`); con lo anterior ya aplicado, solo esas 4 altas. Con el despliegue del back (cambio `back-deploy-pipeline`) y el estado vacío, el plan es `1 to import, 16 to add, 0 to change, 0 to destroy` (las 11 anteriores + SA `turnix-dev-back-deploy`, su binding `workloadIdentityUser` y los 3 bindings de recurso); con lo anterior ya aplicado, solo esas 5 altas. Con autenticación y base de datos (cambio `auth-database-infra`) y el estado vacío, el plan es `1 to import, 28 to add, 0 to change, 0 to destroy` (las 16 anteriores + Identity Platform, 4 de red, instancia, base de datos y usuario IAM del back, job de administración y 3 roles de proyecto de la SA del back); con lo anterior ya aplicado, esas 12 altas y 1 cambio in situ en el servicio `turnix-dev-back` (variables `DB_*` y `vpc_access`). Con la app web de Firebase (cambio `front-auth`) y el estado vacío, el plan es `1 to import, 29 to add, 0 to change, 0 to destroy` (las 28 anteriores + la app web); con lo anterior ya aplicado, solo esa alta (la configuración de la app se lee en el apply).
- Es idempotente: tras el primer apply el recurso ya está en el estado y el bloque no hace nada.
- Vive en el entorno, no en el módulo `hosting`, que sigue siendo genérico. El site por defecto que crea la consola (`<project_id>`) no se gestiona.
- Sustituye a un `terraform import` manual, que sería un paso fácil de olvidar.

**Identity Platform:** si Authentication ya estuviera activado desde la consola, `google_identity_platform_config` existiría y crearla fallaría; se adoptaría con otro bloque `import` (`to = module.identity.google_identity_platform_config.this`, `id = "projects/${var.project_id}/config"`). La consulta en solo lectura del proyecto de dev (`GET https://identitytoolkit.googleapis.com/admin/v2/projects/<project_id>/config`) devolvió `CONFIGURATION_NOT_FOUND`, así que no hay import y el plan la crea.

## Variables

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente de dev. |
| `region` | `string` | `europe-southwest1` | Región por defecto; debe ser una región de un país de la UE: `europe-southwest1`, `europe-west1`, `europe-west3`, `europe-west4`, `europe-west8`, `europe-west9`, `europe-west10`, `europe-west12`, `europe-north1` o `europe-central2` (se rechazan, p. ej., `europe-west2` Londres y `europe-west6` Zúrich). |
| `site_id` | `string` | `turnix-dev-web` | Site de Firebase Hosting; sobrescribible si está ocupado globalmente. |
| `github_repository_id` | `string` | — (obligatoria) | Id numérico del repositorio de GitHub autorizado a desplegar (`gh api repos/<owner>/<repo> --jq .id`); se rechaza `owner/repo`. |
| `network_run_subnet_cidr` | `string` | `10.10.0.0/26` | Subred `turnix-dev-run` de la salida Direct VPC egress de Cloud Run. |
| `network_private_service_cidr` | `string` | `10.20.0.0/20` | Rango de acceso privado a servicios (IP privada de Cloud SQL). |
| `db_tier` | `string` | `db-f1-micro` | Tier de la instancia de Cloud SQL (el más barato). |
| `db_pitr_enabled` | `bool` | `false` | PITR de la instancia. |
| `db_studio_users` | `list(string)` | `[]` | Emails de las personas con Cloud SQL Studio. Solo en `terraform.tfvars` (no versionado). |

Los valores reales van en `terraform.tfvars` (no versionado). Plantilla: `terraform.tfvars.example`.

## Salidas

| Nombre | Descripción |
|---|---|
| `site_id` | Identificador del site (segundo argumento de `front/scripts/deploy.sh`). |
| `default_url` | URL por defecto del site. |
| `firebase_api_key` | API key web de la app web de Firebase del front (`sensitive = true`): variable `FIREBASE_API_KEY` del entorno `dev` de GitHub. Es pública (va en el bundle); se marca `sensitive` solo para no imprimirla en planes ni registros. |
| `firebase_auth_domain` | `authDomain` de Firebase Auth de la app web: variable `FIREBASE_AUTH_DOMAIN` del entorno `dev` de GitHub. |
| `workload_identity_provider` | Proveedor de Workload Identity (nombre completo) para `google-github-actions/auth`. |
| `deploy_service_account_email` | Service account de despliegue del front que suplanta el pipeline. |
| `back_url` | URL `*.run.app` del back: `VITE_API_BASE_URL` al publicar el front y variable `BACK_API_URL` del entorno `dev` de GitHub. |
| `back_image_repository` | Prefijo de las imágenes (`<region>-docker.pkg.dev/<proyecto>/turnix-dev-images`). |
| `back_deploy_service_account_email` | Service account de despliegue del back que suplanta el pipeline del back. |
| `region` | Región de Google Cloud del entorno. |
| `db_instance_connection_name` | `<proyecto>:<región>:turnix-dev-db` (`DB_INSTANCE_CONNECTION_NAME` del back). |
| `db_name` | Base de datos del back (`DB_NAME`). |
| `db_user` | Usuario IAM de BD de la SA del back (`DB_USER`); no es una credencial. |
| `back_admin_job_name` | Job de administración del back (`turnix-dev-back-admin`). |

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
| `FIREBASE_API_KEY` | `terraform output -raw firebase_api_key` (variable, no secreto: la API key web de Firebase es pública; sin ella `deploy-front.yml` falla antes de autenticarse) |
| `FIREBASE_AUTH_DOMAIN` | `terraform output -raw firebase_auth_domain` (sin ella `deploy-front.yml` falla antes de autenticarse) |

```bash
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --env dev --body "$(terraform output -raw workload_identity_provider)"
gh variable set GCP_DEPLOY_SERVICE_ACCOUNT --env dev --body "$(terraform output -raw deploy_service_account_email)"
gh variable set GCP_BACK_DEPLOY_SERVICE_ACCOUNT --env dev --body "$(terraform output -raw back_deploy_service_account_email)"
gh variable set GCP_REGION --env dev --body "$(terraform output -raw region)"
gh variable set FIREBASE_SITE_ID --env dev --body "$(terraform output -raw site_id)"
gh variable set GCP_PROJECT_ID --env dev --body "<project_id>"
gh variable set BACK_API_URL --env dev --body "$(terraform output -raw back_url)"
gh variable set FIREBASE_API_KEY --env dev --body "$(terraform output -raw firebase_api_key)"
gh variable set FIREBASE_AUTH_DOMAIN --env dev --body "$(terraform output -raw firebase_auth_domain)"
```

El pool de Workload Identity queda 30 días en *soft delete* si se destruye y su id no se puede reutilizar: no destruir `module.ci_identity` salvo necesidad (ver el README del módulo).

## Uso

Orden con el back: **1)** re-aplicar [`arch/bootstrap`](../../bootstrap/) (APIs `run` y `artifactregistry` y, con `auth-database-infra`, `identitytoolkit`, `sqladmin`, `servicenetworking` y `compute`); **2)** `plan` + `apply` de este entorno (crea registry, SA y servicio con la imagen `hello`); **3)** publicar el back con [`back/scripts/deploy-back.sh`](../../../back/scripts/deploy-back.sh) (ver [`arch/README.md`](../../README.md)).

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
bash arch/envs/dev/tests/import_test.sh   # el plan importa Firebase en lugar de crearlo y configura la app web, ci_identity, el back, los permisos de su despliegue, la red, la BD, Identity Platform y el job
```

Los mock providers no pueden importar: los tests simulan el recurso importado con `override_resource`. Como las aserciones de `terraform test` no ven la acción planificada (crear/importar), `tests/import_test.sh` la comprueba en la salida `-verbose` de `tests/import.tftest.hcl`. El mismo script comprueba también ahí las entradas de `module.ci_identity` (pool `turnix-dev-github`, SAs `turnix-dev-front-deploy` y `turnix-dev-back-deploy`, binding `workloadIdentityUser` de la SA del back y `attribute_condition` con el `repository_id` de la variable y `refs/heads/main`), y la configuración interna del back (repositorio `turnix-dev-images` `DOCKER`, SA y servicio `turnix-dev-back`, ingress, `CORS_ALLOWED_ORIGINS`, sonda en `/health`, escalado, `deletion_protection`, binding `allUsers`/`roles/run.invoker` y ausencia de `roles/owner`/`roles/editor`), los tres bindings de recurso de la SA de despliegue del back, la configuración interna de los módulos de `auth-database-infra` (Identity Platform, red, instancia y usuario IAM de la BD sin contraseña ni `BUILT_IN`, ningún recurso de Secret Manager, variables `DB_*` y `vpc_access` del servicio y del job, SA y `max_retries` del job, ninguna SA ni binding de invocación del job, roles de proyecto de la SA del back y ningún miembro `user:` por defecto) la app web de Firebase del front (`turnix-dev-web`, proyecto y `deletion_policy = "ABANDON"`) con sus salidas `firebase_api_key` (`sensitive value`) y `firebase_auth_domain` (el `authDomain` se lee en el apply, así que solo se ve en el plan) y el recuento `1 to import, 29 to add, 0 to change, 0 to destroy`, que las aserciones de `terraform test` no pueden ver dentro del módulo; `tests/dev.tftest.hcl` comprueba las salidas (incluidas `back_url`, `back_image_repository`, `back_deploy_service_account_email` y `region`), las de los módulos y los roles, recursos y miembro de los tres bindings de la SA de despliegue del back (ninguno para la SA del front); y, de `auth-database-infra`, los escenarios *Protección en dev*, *Usuario IAM del back*, *Roles de proyecto cerrados*, *Ninguna otra SA con acceso a la BD*, *Persona autorizada*, *Sin personas por defecto*, *Variables de BD en el servicio* y *Salida a la VPC* (sobre `local.back_env` y `local.back_vpc_egress`), *Job planificado* y *Dominios de dev*; y, de `front-auth`, que el plan incluye la app web de `module.hosting` y que la salida `firebase_api_key` está marcada `sensitive`.

`.terraform.lock.hcl` se versiona para fijar las versiones exactas de `google` y `google-beta`.
