# Guía de despliegue del entorno `dev`

Procedimiento completo para desplegar el entorno `dev` de Turnix en Google Cloud con Firebase Hosting y publicar en él la aplicación web (`front/`) (cambio de OpenSpec `gcp-static-deploy`, specs `web-hosting` y `web-app-shell`, issue #1), y la configuración del despliegue continuo con GitHub Actions (cambio `front-deploy-pipeline`, spec `continuous-delivery`, issue #5; ver [sección 11](#11-despliegue-continuo)), y el back (`back/`, FastAPI) en Cloud Run con su imagen en Artifact Registry (cambio `back-skeleton`, specs `api-service`, `api-contract`, `api-deployment` y `web-api-status`, issue #6; ver [4.3](#43-publicar-el-back-en-cloud-run)), con su despliegue continuo desde `main` (cambio `back-deploy-pipeline`, specs `continuous-delivery` y `api-deployment`, issue #16; ver [sección 11](#11-despliegue-continuo)), y Firebase Auth, la red privada y Cloud SQL (cambio `auth-database-infra`, specs `identity-platform`, `database-infrastructure`, `api-deployment` e `infrastructure-bootstrap`, issue #26; ver [4.4](#44-autenticación-y-base-de-datos-pasos-manuales)), y el inicio de sesión del front con Firebase Auth y la app web de Firebase que lo configura (cambio `front-auth`, specs `web-auth`, `identity-platform`, `continuous-delivery` y `web-hosting`, issue #28; ver [4.5](#45-app-web-de-firebase-para-el-inicio-de-sesión-del-front)).

> **Esta guía la ejecuta una persona.** `terraform apply`, `terraform destroy`, `terraform import`, `firebase deploy`, la publicación del back (`docker push`, `gcloud run services update` / `update-traffic`) y los cambios de configuración de GitHub (entornos, variables, protección de ramas, activar o desactivar workflows) modifican recursos reales: solo se ejecutan con aprobación explícita del humano responsable. Los agentes de IA solo pueden ejecutar `validate`, `test` y `plan` (ver [`AGENTS.md`](../../AGENTS.md), sección 5, *Infraestructura*).

En los ejemplos se usa el proyecto ficticio `turnix-dev-example`; sustitúyelo por el ID real del proyecto de `dev`, que **nunca** se versiona.

Para la guía práctica paso a paso, con los comandos listos para copiar, consulta [`arch/README.md`](../../arch/README.md); esta guía es la referencia completa (permisos, recuperación y resolución de problemas). El detalle del front está en [`front/README.md`](../../front/README.md) y el del back en [`back/README.md`](../../back/README.md). Para dar de alta el primer superadministrador de un entorno ya desplegado, ver la [guía del primer superadministrador](first-superadmin.md).

## 1. Visión general

```mermaid
flowchart LR
    A[Requisitos previos<br/>herramientas y credenciales] --> B[arch/bootstrap<br/>estado local, una sola vez]
    B -->|bucket turnix-dev-tfstate| C[arch/envs/dev<br/>init / plan / apply]
    C -->|registry + servicio turnix-dev-back| K[back/scripts/deploy-back.sh<br/>docker build + push<br/>+ gcloud run services update]
    K -->|back_url → VITE_API_BASE_URL| D
    C -->|site_id + configuración web de Firebase| D[front/scripts/deploy.sh<br/>pnpm build + firebase deploy]
    D --> E[Comprobación<br/>back, front, CORS e inicio de sesión]
    C -->|salidas de ci-identity, region, back_url<br/>y configuración web de Firebase| F[Entorno dev de GitHub<br/>9 variables]
    F --> G[deploy-front.yml<br/>push a main]
    G --> D
    F --> H[deploy-back.yml<br/>push a main]
    H --> K
```

| Pieza | Ruta | Qué hace |
|---|---|---|
| Bootstrap | [`arch/bootstrap/`](../../arch/bootstrap/) | Habilita las APIs base y crea el bucket `turnix-dev-tfstate` del estado remoto. Estado **local**. |
| Módulo de hosting | [`arch/modules/hosting/`](../../arch/modules/hosting/) | Activa Firebase sobre el proyecto existente, crea el site de Firebase Hosting y registra la app web de Firebase del front, de la que salen la API key web y el `authDomain` del inicio de sesión ([4.5](#45-app-web-de-firebase-para-el-inicio-de-sesión-del-front)). |
| Módulo de identidad de CI | [`arch/modules/ci-identity/`](../../arch/modules/ci-identity/) | Identidad de despliegue sin claves para GitHub Actions (Workload Identity Federation): pool, proveedor restringido al repositorio y a `main`, y una service account de despliegue por componente (`turnix-dev-front-deploy` y `turnix-dev-back-deploy`). |
| Módulo de registro | [`arch/modules/registry/`](../../arch/modules/registry/) | Repositorio Docker de Artifact Registry `turnix-<env>-images`. |
| Módulo de servicio Cloud Run | [`arch/modules/run-service/`](../../arch/modules/run-service/) | Service account propia y servicio Cloud Run genérico (privado por defecto; `public = true` solo para el back). |
| Entorno `dev` | [`arch/envs/dev/`](../../arch/envs/dev/) | Instancia los módulos `hosting`, `ci-identity`, `registry` y `run-service` (servicio `turnix-dev-back`), concede a `turnix-dev-back-deploy` sus tres roles de recurso e importa Firebase si ya está activo (`imports.tf`); estado remoto en el bucket del bootstrap con prefijo `envs/dev`. |
| Autenticación y base de datos | [`arch/modules/network/`](../../arch/modules/network/), [`arch/modules/database/`](../../arch/modules/database/), [`arch/modules/identity/`](../../arch/modules/identity/) y [`arch/modules/run-job/`](../../arch/modules/run-job/) | Red privada `turnix-dev-vpc`, Cloud SQL `turnix-dev-db` con autenticación IAM, Firebase Auth sin registro público y job de administración `turnix-dev-back-admin` ([4.4](#44-autenticación-y-base-de-datos-pasos-manuales)). |
| API (back) | [`back/`](../../back/) | FastAPI con `GET /health` y `GET /api/v1/ping` (contrato en [`docs/contracts/`](../contracts/README.md)); [`back/scripts/deploy-back.sh`](../../back/scripts/deploy-back.sh) construye su imagen y la publica en `turnix-dev-back`. |
| Aplicación web | [`front/`](../../front/) | SPA React; [`front/scripts/deploy.sh`](../../front/scripts/deploy.sh) la compila (con la URL del back en `VITE_API_BASE_URL`) y la publica con la Firebase CLI usando [`front/firebase.json`](../../front/firebase.json). La página de estado (`/estado`, con sesión iniciada) llama a `GET /api/v1/ping` y muestra su estado. |
| Despliegue continuo | [`.github/workflows/`](../../.github/workflows/) | Comprobaciones del front y del back en cada PR y publicación automática e independiente del front y del back en `dev` en cada push a `main` ([sección 11](#11-despliegue-continuo)). El back también puede publicarse a mano ([4.3](#43-publicar-el-back-en-cloud-run)). |

Nada de esto crea el proyecto GCP, la organización ni la facturación: el proyecto de `dev` ya debe existir con facturación activa.

### 1.1. Ejecución en tres niveles

El back se puede probar en tres niveles, de menor a mayor coste; los dos primeros no necesitan credenciales ni Google Cloud (design D7 de `back-skeleton`):

| Nivel | Back | Front | Detalle |
|---|---|---|---|
| 1. Proceso | `cd back && uv run fastapi dev src/turnix_back/main.py` (puerto 8000, recarga automática) | `cd front && pnpm dev` (puerto 5173; `VITE_API_BASE_URL` por defecto `http://localhost:8000`) | [`back/README.md`](../../back/README.md), [`front/README.md`](../../front/README.md) |
| 2. Contenedor (la misma imagen que Cloud Run) | `docker build -t turnix-back back/` y `docker run --rm -p 8000:8080 turnix-back` | Igual que en el nivel 1 | [`back/README.md`](../../back/README.md) |
| 3. `dev` en GCP | `back/scripts/deploy-back.sh` publica en Cloud Run ([4.3](#43-publicar-el-back-en-cloud-run)) | `front/scripts/deploy.sh` con `VITE_API_BASE_URL` = `back_url` ([sección 5](#5-publicar-el-front)) | Esta guía y [`arch/README.md`](../../arch/README.md) |

En local, CORS ya admite `http://localhost:5173` (`pnpm dev`) y `http://localhost:4173` (`pnpm preview`), valores por defecto de `CORS_ALLOWED_ORIGINS`. La publicación usa Docker local + push precisamente para que la imagen probada en el nivel 2 sea la que se sube en el nivel 3.

## 2. Requisitos previos

### 2.1. Herramientas

| Herramienta | Versión | Uso | Comprobación |
|---|---|---|---|
| Terraform | ≥ 1.9 (`required_version = ">= 1.9"`) | Bootstrap y entorno | `terraform version` |
| tflint | — (ruleset `google` 0.41.0, se descarga con `tflint --init`) | Lint de Terraform | `tflint --version` |
| checkov | — | Análisis de seguridad de Terraform | `checkov --version` |
| shellcheck | — | Lint de los scripts de shell (`arch/envs/dev/tests/import_test.sh`) | `shellcheck --version` |
| Node | 22 (`engines.node >= 22` en `front/package.json`) | Compilar el front | `node --version` |
| pnpm | la fijada en `packageManager` de `front/package.json` | Dependencias y build del front | `corepack enable pnpm && pnpm --version` |
| Firebase CLI (`firebase-tools`) | — | Publicar el front | `firebase --version` (instalación: `npm install -g firebase-tools`) |
| Google Cloud CLI (`gcloud`) | — | Credenciales ADC para Terraform; publicar el back en Cloud Run | `gcloud --version` |
| Python | 3.12 (`back/.python-version`; `uv` lo usa o lo descarga) | Back | `uv run python --version` (desde `back/`) |
| uv | — | Dependencias, tests y exportación del contrato del back; lo exige el hook `pre-commit` en commits que tocan `back/` | `uv --version` |
| Docker | — | Construir y probar la imagen del back y subirla a Artifact Registry | `docker --version` |

pnpm se activa con Corepack (incluido en Node, sin `sudo`) y las dependencias del front se instalan una vez por clon:

```bash
corepack enable pnpm
cd front
pnpm install
pnpm exec playwright install chromium   # solo para los e2e de la verificación local
```

Los providers de Terraform (`hashicorp/google` y `hashicorp/google-beta`, `~> 8.12`) se descargan con `terraform init`; sus versiones exactas están fijadas en los `.terraform.lock.hcl` versionados de `arch/bootstrap/` y `arch/envs/dev/`.

### 2.2. Credenciales

Terraform usa las *Application Default Credentials* (ADC) de tu usuario. `google_firebase_project` exige además un *quota project* cuando se usan credenciales de usuario; por eso los providers de `arch/envs/dev/providers.tf` llevan `user_project_override = true` y `billing_project = project_id`, y el ADC debe tener fijado el proyecto de cuota:

```bash
gcloud auth application-default login
gcloud auth application-default set-quota-project turnix-dev-example
```

La Firebase CLI tiene su propia sesión:

```bash
firebase login
firebase projects:list    # el proyecto de dev debe aparecer tras el apply de envs/dev
```

> **Indica siempre el proyecto de forma explícita.** El proyecto por defecto de `gcloud` (y el que recuerde la Firebase CLI) puede ser otro distinto de `dev`. En esta guía el proyecto se pasa siempre: `project_id` en `terraform.tfvars` (o `-var project_id=...`) para Terraform y `--project` para `firebase`. Si vas a usar `gcloud` directamente, fíjalo antes y compruébalo:
>
> ```bash
> gcloud config set project turnix-dev-example
> gcloud config get-value project
> ```

### 2.3. Permisos en el proyecto de `dev`

Tu usuario necesita en el proyecto, como mínimo, permisos para:

| Acción | Rol orientativo |
|---|---|
| Habilitar APIs (`google_project_service`) y usar el proyecto como *quota project* | `roles/serviceusage.serviceUsageAdmin` (incluye `serviceusage.services.use`) |
| Crear y gestionar el bucket de estado y leer/escribir el estado remoto | `roles/storage.admin` |
| Activar Firebase en el proyecto y crear el site de Hosting | `roles/firebase.admin` |
| Publicar contenido con `firebase deploy` | `roles/firebasehosting.admin` (incluido en `roles/firebase.admin`) |
| Crear el repositorio de imágenes y subir imágenes (`docker push`) | `roles/artifactregistry.admin` |
| Crear el servicio Cloud Run del back, hacerlo público y desplegar revisiones (`gcloud run services update`) | `roles/run.admin` |
| Crear la service account del back y desplegar con ella | `roles/iam.serviceAccountAdmin` y `roles/iam.serviceAccountUser` |
| Crear la VPC, la subred y el acceso privado a servicios ([4.4](#44-autenticación-y-base-de-datos-pasos-manuales)) | `roles/compute.networkAdmin` y `roles/servicenetworking.networksAdmin` |
| Crear la instancia de Cloud SQL, su base de datos y sus usuarios IAM | `roles/cloudsql.admin` |
| Configurar Firebase Auth / Identity Platform | `roles/identityplatform.admin` (incluido en `roles/firebase.admin`) |
| Conceder roles de proyecto a la service account del back y a las personas de `db_studio_users` | `roles/resourcemanager.projectIamAdmin` |

En un proyecto de `dev` personal suele bastar con ser `Owner`. Los roles anteriores son la alternativa granular; si alguna operación falla con `403`, el mensaje de error indica el permiso concreto que falta.

### 2.4. Facturación activa (plan Blaze)

El proyecto de `dev` **debe tener una cuenta de facturación vinculada** (plan Blaze de Firebase). Sin ella falla la creación del bucket de estado en el bootstrap (ver [resolución de problemas](#10-resolución-de-problemas)). Un proyecto creado desde la consola de Firebase suele quedarse en el plan **Spark**, sin facturación.

Comprobar (debe devolver `True`):

```bash
gcloud billing projects describe turnix-dev-example --format='value(billingEnabled)'
```

Vincular una cuenta de facturación si devuelve `False`:

```bash
gcloud billing accounts list                     # anota el ACCOUNT_ID de una cuenta abierta
gcloud billing projects link turnix-dev-example --billing-account=<ACCOUNT_ID>
```

Vincular requiere permisos sobre la cuenta de facturación (p. ej. `roles/billing.user`) además de los del proyecto (`Owner` o `roles/billing.projectManager`).

> **Recomendado:** crea una alerta de presupuesto en la cuenta de facturación (Cloud Console → *Facturación* → *Presupuestos y alertas*) con un importe bajo. Hasta el cambio `auth-database-infra` (issue #26) este entorno solo usaba un bucket de estado, Firebase Hosting y Cloud Run, con coste mínimo; la instancia de Cloud SQL añade un coste fijo pequeño ([4.4](#44-autenticación-y-base-de-datos-pasos-manuales)). La alerta avisa de cualquier sorpresa.

## 3. Bootstrap (una sola vez por proyecto)

[`arch/bootstrap/`](../../arch/bootstrap/) habilita las APIs `serviceusage`, `cloudresourcemanager`, `storage`, `firebase` y `firebasehosting`, más `iam`, `iamcredentials` y `sts` para el despliegue continuo `run` y `artifactregistry` para el back, e `identitytoolkit`, `sqladmin`, `servicenetworking` y `compute` para Firebase Auth, Cloud SQL y la red privada ([4.4](#44-autenticación-y-base-de-datos-pasos-manuales)) (todas con `disable_on_destroy = false`), y crea el bucket `turnix-<environment>-tfstate`: región UE, versionado, acceso uniforme, `public_access_prevention = "enforced"`, `force_destroy = false` y `prevent_destroy = true`. Detalle en su [README](../../arch/bootstrap/README.md).

Como crea el bucket del estado remoto, **guarda su propio estado en local** (`arch/bootstrap/terraform.tfstate`, ignorado por git). Se aplica una sola vez por proyecto.

Variables (`arch/bootstrap/variables.tf`):

| Variable | Obligatoria | Por defecto | Notas |
|---|---|---|---|
| `project_id` | sí | — | ID del proyecto GCP existente. |
| `environment` | sí | — | `dev` o `prod`; aquí, `dev`. Determina el nombre del bucket (`turnix-dev-tfstate`). |
| `region` | no | `europe-southwest1` | Lista cerrada de regiones en países de la UE: `europe-southwest1`, `europe-west1`, `europe-west3`, `europe-west4`, `europe-west8`, `europe-west9`, `europe-west10`, `europe-west12`, `europe-north1`, `europe-central2`. Cualquier otra (p. ej. `europe-west2` Londres, `europe-west6` Zúrich o `us-central1`) falla en la validación. |

Pasos, desde la carpeta `arch/` (como en la sección *Comandos* de [`arch/AGENTS.md`](../../arch/AGENTS.md)):

```bash
cd arch
cp bootstrap/terraform.tfvars.example bootstrap/terraform.tfvars   # editar project_id (no se versiona)
terraform -chdir=bootstrap init
terraform -chdir=bootstrap plan -out=tfplan    # revisar: 15 recursos a crear (14 APIs + bucket)
terraform -chdir=bootstrap apply tfplan        # solo con aprobación explícita
terraform -chdir=bootstrap output -raw state_bucket_name   # → turnix-dev-tfstate
```

La salida `state_bucket_name` es el valor de `bucket` que necesita `arch/envs/dev/backend.hcl`.

**Re-aplicar al añadir APIs.** Si el bootstrap ya se aplicó antes de que existieran `iam`, `iamcredentials` y `sts` (necesarias para el [despliegue continuo](#11-despliegue-continuo)), se repiten `plan` y `apply` con el mismo estado local: es idempotente y el plan solo debe mostrar las 3 altas de `google_project_service.base[...]`, sin cambios en el bucket. Lo mismo para el back (cambio `back-skeleton`): si el bootstrap ya estaba aplicado sin `run` ni `artifactregistry`, el plan solo debe mostrar `Plan: 2 to add, 0 to change, 0 to destroy` (esas dos APIs), y debe aplicarse **antes** del `apply` de `envs/dev` que crea el repositorio de imágenes y el servicio del back. Igual con las 4 APIs de `auth-database-infra` (issue #26): `Plan: 4 to add, 0 to change, 0 to destroy`, antes del `apply` de `envs/dev` que crea la red, Cloud SQL e Identity Platform ([4.4](#44-autenticación-y-base-de-datos-pasos-manuales)). Detalle en el [README del bootstrap](../../arch/bootstrap/README.md) y en [`arch/README.md` §3](../../arch/README.md#3-bootstrap-una-sola-vez-por-proyecto).

> Guarda una copia de `arch/bootstrap/terraform.tfstate` fuera del repositorio (no contiene secretos, pero facilita recuperar la gestión del bootstrap). Si se pierde, ver la [sección 9](#9-si-se-pierde-el-estado-local-del-bootstrap).

## 4. Entorno `dev`: init, plan y apply

[`arch/envs/dev/`](../../arch/envs/dev/) instancia el módulo [`hosting`](../../arch/modules/hosting/README.md), que gestiona `google_firebase_project` (Firebase sobre el proyecto; si ya está activo se importa, ver [4.1](#41-import-de-firebase-ya-activo-importstf)) y crea `google_firebase_hosting_site`, y el módulo [`ci-identity`](../../arch/modules/ci-identity/README.md) con la identidad de despliegue de GitHub Actions ([sección 11](#11-despliegue-continuo)), el módulo [`registry`](../../arch/modules/registry/README.md) (repositorio `turnix-dev-images`) y el módulo [`run-service`](../../arch/modules/run-service/README.md) como `module.back` (service account y servicio Cloud Run `turnix-dev-back`, público, con `/health` como sonda de vida y `CORS_ALLOWED_ORIGINS` derivado del `site_id`). Detalle en su [README](../../arch/envs/dev/README.md).

Variables (`arch/envs/dev/variables.tf`):

| Variable | Obligatoria | Por defecto | Notas |
|---|---|---|---|
| `project_id` | sí | — | Sin valor, `plan` falla pidiendo la variable. |
| `region` | no | `europe-southwest1` | Misma lista cerrada de regiones UE que el bootstrap. |
| `site_id` | no | `turnix-dev-web` | Solo minúsculas, dígitos y guiones (`^[a-z0-9-]+$`, validado en el módulo). **Es global en Firebase**: si `turnix-dev-web` ya está ocupado por otro proyecto, el `apply` falla; cambia el valor en `terraform.tfvars` (p. ej. `turnix-dev-web-2`) y repite `plan`/`apply`. |
| `github_repository_id` | sí | — | Id **numérico** del repositorio de GitHub autorizado a desplegar (`gh api repos/<owner>/<repo> --jq .id`; en los ejemplos, el ficticio `123456789`). Se rechaza `owner/repo`. |

Salidas: `site_id` (segundo argumento de `front/scripts/deploy.sh`), `default_url` (`https://<site_id>.web.app`), `workload_identity_provider` y `deploy_service_account_email` (estas dos y `site_id` se copian a las variables del entorno `dev` de GitHub, ver [11.3](#113-entorno-dev-de-github-y-sus-variables)), `back_url` (URL `*.run.app` del back: `VITE_API_BASE_URL` del front y variable `BACK_API_URL` de GitHub), `back_image_repository` (ruta del repositorio de imágenes donde publica `deploy-back.sh`), `back_deploy_service_account_email` (service account `turnix-dev-back-deploy`: variable `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` de GitHub), `region` (variable `GCP_REGION` de GitHub) y, desde `front-auth`, `firebase_api_key` (API key web de la app web de Firebase, `sensitive`: variable `FIREBASE_API_KEY` de GitHub y `VITE_FIREBASE_API_KEY` del build) y `firebase_auth_domain` (variable `FIREBASE_AUTH_DOMAIN` de GitHub y `VITE_FIREBASE_AUTH_DOMAIN` del build), ver [4.5](#45-app-web-de-firebase-para-el-inicio-de-sesión-del-front).

El estado se guarda en el backend `gcs` con prefijo `envs/dev` (fijado en `arch/envs/dev/backend.tf`); el bucket llega por `backend.hcl`, que no se versiona.

### 4.1. Import de Firebase ya activo (`imports.tf`)

Si el proyecto se creó desde la consola de Firebase, Firebase ya está activo y crear `google_firebase_project` fallaría con *already exists*. Por eso [`arch/envs/dev/imports.tf`](../../arch/envs/dev/imports.tf) declara un bloque `import` que **adopta** el proyecto Firebase existente en el estado en lugar de crearlo (design D7):

```hcl
import {
  to = module.hosting.google_firebase_project.this
  id = "projects/${var.project_id}"
}
```

- El primer `plan` debe mostrar `Plan: 1 to import, 16 to add, 0 to change, 0 to destroy`: se importa Firebase y se crean el site `turnix-dev-web` (o el `site_id` configurado), los 6 recursos de la identidad del front en `module.ci_identity` (pool, proveedor, service account `turnix-dev-front-deploy`, binding `workloadIdentityUser` y 2 roles de proyecto), los 4 del back (repositorio `turnix-dev-images`, service account `turnix-dev-back`, servicio `turnix-dev-back` y binding `allUsers` con `roles/run.invoker`) y los 5 de la identidad de despliegue del back (service account `turnix-dev-back-deploy`, su binding `workloadIdentityUser` y sus 3 roles de recurso, [11.2](#112-requisitos-los-aplica-el-humano)). Si el site y la identidad del front ya estaban aplicados (antes del cambio `back-skeleton`), solo aparecen las 9 altas del back; si también estaba aplicado el back, solo las 5 de su identidad de despliegue. Si el plan muestra cualquier destrucción o reemplazo, no se aplica.
- Desde el cambio `auth-database-infra` (issue #26) el plan incluye además la red, Cloud SQL, Identity Platform (alta o import), los roles de proyecto y el job de administración, y `turnix-dev-back` cambia in situ. El recuento exacto, con su desglose, está en [`arch/envs/dev/tests/import_test.sh`](../../arch/envs/dev/tests/import_test.sh); los pasos, en [4.4](#44-autenticación-y-base-de-datos-pasos-manuales).
- Es **idempotente**: tras el primer `apply` el recurso ya está en el estado y el bloque no hace nada; los planes siguientes no vuelven a importar.
- No hace falta ningún `terraform import` manual.

> **Site por defecto.** Un proyecto creado desde la consola de Firebase tiene ya un site de Hosting por defecto con el mismo nombre que el proyecto (`<project_id>`, p. ej. `turnix-dev-example.web.app`). Terraform **no** lo gestiona ni lo toca. El front se publica en el site propio de Turnix, `turnix-dev-web` (`https://turnix-dev-web.web.app`); no confundas ambas URLs al comprobar el despliegue.

### 4.2. Pasos

Desde la carpeta `arch/` (como en la sección *Comandos* de [`arch/AGENTS.md`](../../arch/AGENTS.md)):

```bash
cd arch
cp envs/dev/backend.hcl.example envs/dev/backend.hcl             # bucket = "turnix-dev-tfstate" (salida del bootstrap)
cp envs/dev/terraform.tfvars.example envs/dev/terraform.tfvars   # project_id y github_repository_id reales; site_id si hace falta
terraform -chdir=envs/dev init -reconfigure -backend-config=backend.hcl
terraform -chdir=envs/dev plan -out=tfplan     # revisar el recuento esperado (4.1 y 4.4); nunca destrucciones
terraform -chdir=envs/dev apply tfplan         # solo con aprobación explícita (lo ejecuta el humano)
terraform -chdir=envs/dev output site_id
terraform -chdir=envs/dev output default_url
terraform -chdir=envs/dev output back_url
```

Con `-chdir`, la ruta de `-backend-config=backend.hcl` se resuelve dentro de `envs/dev/`. `-reconfigure` evita que Terraform intente migrar el estado si antes se hizo `init -backend=false` (verificación local, [sección 7](#7-verificación-local-de-calidad-sin-credenciales)) u otro `init` con otra configuración de backend; tras la verificación local hay que repetir este `init` antes del siguiente plan real.

Tras el primer `apply`, `turnix-dev-back` sirve la imagen pública `us-docker.pkg.dev/cloudrun/container/hello`, porque aún no hay ninguna imagen en `turnix-dev-images`; responde `200` en cualquier ruta (también en `/health`) hasta la primera publicación del back ([4.3](#43-publicar-el-back-en-cloud-run)). Terraform ignora después los cambios de imagen que hace `gcloud` (`lifecycle.ignore_changes`), así que un `plan` posterior no vuelve a `hello`. La service account `turnix-dev-back` no tenía roles hasta el cambio `auth-database-infra` (issue #26), que le da exactamente `roles/cloudsql.client`, `roles/cloudsql.instanceUser` y `roles/firebaseauth.admin` ([4.4](#44-autenticación-y-base-de-datos-pasos-manuales)).

### 4.3. Publicar el back en Cloud Run

[`back/scripts/deploy-back.sh`](../../back/scripts/deploy-back.sh) `<project_id> <region> [version]` construye la imagen de `back/` con Docker local (`--platform linux/amd64`, `APP_VERSION=<version>`), la etiqueta como `<region>-docker.pkg.dev/<project_id>/turnix-dev-images/back:<version>`, la sube con `docker push` y la despliega con `gcloud run services update turnix-dev-back --image ...`. La versión por defecto es `<X.Y.Z>-<sha7>`, que calcula [`back/scripts/back-version.sh`](../../back/scripts/back-version.sh): la `version` de la sección `[project]` de `back/pyproject.toml` seguida de los 7 primeros caracteres del commit (`git rev-parse --short=7 HEAD`), p. ej. `0.3.0-3f2c1ab`. Es la misma versión que publica el despliegue continuo ([sección 11](#11-despliegue-continuo)), así que la publicación manual y la automática etiquetan igual. Si no puede calcularla (p. ej. `back/pyproject.toml` sin `version` en `[project]`), termina con error sin invocar `docker` ni `gcloud`. Si faltan argumentos, `docker` o `gcloud`, o falla un paso, termina con error sin ejecutar los siguientes. Qué hace cada paso y por qué, en [`arch/README.md` §4.1](../../arch/README.md#41-publicar-el-back-en-cloud-run).

Requiere el bootstrap re-aplicado ([sección 3](#3-bootstrap-una-sola-vez-por-proyecto)) y el `apply` de `envs/dev`. Desde la **raíz del repositorio** (los scripts localizan `back/` y la raíz por su propia ruta, así que también funcionan desde otro directorio con la ruta adecuada) y solo con aprobación explícita:

```bash
PROJECT_ID=turnix-dev-example
gcloud auth configure-docker europe-southwest1-docker.pkg.dev        # una vez por máquina
bash back/scripts/back-version.sh                                               # muestra la versión por defecto, p. ej. 0.3.0-3f2c1ab
bash back/scripts/deploy-back.sh "$PROJECT_ID" europe-southwest1                # versión = <X.Y.Z>-<sha7> de HEAD
bash back/scripts/deploy-back.sh "$PROJECT_ID" europe-southwest1 0.3.0-3f2c1ab  # versión explícita
```

`GET /api/v1/ping` devuelve como `version` la versión publicada; las comprobaciones están en la [sección 6](#6-comprobación) y la vuelta atrás en la [sección 8](#8-vuelta-atrás).

### 4.4. Autenticación y base de datos: pasos manuales

El cambio `auth-database-infra` (issue #26, decisión en el [ADR 0003](../adr/0003-acceso-privado-base-de-datos.md)) añade a `envs/dev`:

- **Red privada** (módulo [`network`](../../arch/modules/network/README.md)): VPC `turnix-dev-vpc`, subred `turnix-dev-run` para la salida de Cloud Run y rango de acceso privado a servicios.
- **Cloud SQL** (módulo [`database`](../../arch/modules/database/README.md)): instancia `turnix-dev-db` (PostgreSQL 17, `db-f1-micro`, solo IP privada, `deletion_protection = true`), base de datos `turnix` y usuarios IAM, sin contraseñas.
- **Firebase Auth / Identity Platform** (módulo [`identity`](../../arch/modules/identity/README.md)): email y contraseña, registro público desactivado y dominios autorizados del site (más `localhost`). Si ya estaba activado en el proyecto, se importa.
- **Job de administración** (módulo [`run-job`](../../arch/modules/run-job/README.md)): `turnix-dev-back-admin`, con la identidad, la red y la configuración de BD del back.
- **Servicio del back**: `turnix-dev-back` sale a la VPC (Direct VPC egress) y recibe `DB_INSTANCE_CONNECTION_NAME`, `DB_NAME` y `DB_USER`. Su service account recibe `roles/cloudsql.client`, `roles/cloudsql.instanceUser` y `roles/firebaseauth.admin`.

La nueva variable `db_studio_users` (lista de emails, vacía por defecto) indica las personas que pueden consultar la BD con Cloud SQL Studio. Sus emails reales **solo** se escriben en `envs/dev/terraform.tfvars`, que no se versiona. Las demás variables nuevas (tier, rangos de red, PITR) tienen valores por defecto; detalle en [`arch/envs/dev/README.md`](../../arch/envs/dev/README.md).

Todos los pasos los ejecuta el humano, en orden y con aprobación explícita. En los ejemplos, el proyecto ficticio `turnix-dev-example` y la persona ficticia `ana.perez@example.com`.

**1. Re-aplicar el bootstrap.** Habilita `identitytoolkit`, `sqladmin`, `servicenetworking` y `compute`. Va **antes** del `apply` de `envs/dev` ([sección 3](#3-bootstrap-una-sola-vez-por-proyecto)):

```bash
cd arch
terraform -chdir=bootstrap plan -out=tfplan    # esperado: Plan: 4 to add, 0 to change, 0 to destroy (las 4 APIs)
terraform -chdir=bootstrap apply tfplan
```

**2. `plan` y `apply` de `envs/dev`.** **Antes del primer `apply`**, da valor a `db_studio_users` con las personas autorizadas: en `envs/dev/terraform.tfvars` (`db_studio_users = ["ana.perez@example.com"]`) o, con la configuración de [`arch/README.md` §2.1](../../arch/README.md#21-inicialización-local-una-vez-por-máquina), en `~/.bashrc` (`export TF_VAR_db_studio_users='["ana.perez@example.com"]'`). Si se olvida, el usuario IAM de esa persona no existe y su `GRANT` del paso 3 falla con `role "<email>" does not exist`: se añade la variable y se repiten `plan`/`apply` (`3 to add`: su usuario y sus dos roles). Mantén la variable siempre definida: si falta en un `plan` posterior, Terraform propone borrar esos usuarios. Después, como en [4.2](#42-pasos):

```bash
terraform -chdir=envs/dev init -reconfigure -backend-config=backend.hcl
terraform -chdir=envs/dev plan -out=tfplan
terraform -chdir=envs/dev apply tfplan
```

Antes de aplicar, revisa el plan:

- **Ninguna destrucción ni reemplazo.**
- `turnix-dev-back` solo cambia **in situ** (red y variables de entorno).
- Aparecen el alta o el import de la configuración de Identity Platform, la red, la instancia y su base de datos, los usuarios IAM, los roles de proyecto y el job.
- El recuento exacto, con su desglose, está en [`arch/envs/dev/tests/import_test.sh`](../../arch/envs/dev/tests/import_test.sh).

Si algo no cuadra, no se aplica. La creación de la instancia de Cloud SQL tarda varios minutos.

> **Identity Platform.** Este `apply` activa Identity Platform en el proyecto, un upgrade de Firebase Authentication difícil de revertir. Exige facturación activa ([2.4](#24-facturación-activa-plan-blaze)) y no tiene coste hasta 50 000 usuarios activos al mes. Cloud SQL, en cambio, sí tiene **coste fijo** aunque no se use (pocos euros al mes con `db-f1-micro`).

**3. Privilegios SQL iniciales (una sola vez).** Los usuarios IAM se crean sin privilegios. Hay que dar al back la propiedad de la BD `turnix`, para que sus migraciones creen el esquema, y lectura a las personas. Se hace como `postgres` desde Cloud SQL Studio:

1. Fija la contraseña de `postgres`. La pide por teclado, así que no queda en el historial de la shell:

   ```bash
   gcloud sql users set-password postgres --instance=turnix-dev-db \
     --project turnix-dev-example --prompt-for-password
   ```

   Úsala solo para este paso. **No la guardes** en ningún fichero versionado ni la compartas en issues, PRs o chats. Al terminar se inutiliza (punto 7).
2. En la consola: *Cloud SQL* → `turnix-dev-db` → *Cloud SQL Studio*. Entra en la base de datos `turnix` con el usuario integrado `postgres` y esa contraseña.
3. Da la propiedad de la BD al back, con su usuario IAM (`turnix-dev-back@<proyecto>.iam`). `postgres` no es miembro de ese rol y PostgreSQL exige serlo para transferirle la propiedad (si no, falla con `must be able to SET ROLE`), así que se le añade al rol, se transfiere y se le retira:

   ```sql
   GRANT "turnix-dev-back@turnix-dev-example.iam" TO postgres;
   ALTER DATABASE turnix OWNER TO "turnix-dev-back@turnix-dev-example.iam";
   REVOKE "turnix-dev-back@turnix-dev-example.iam" FROM postgres;
   ```

   Comprueba el resultado: `SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = 'turnix';` debe devolver el usuario del back.
4. Da lectura a cada persona de `db_studio_users`:

   ```sql
   GRANT pg_read_all_data TO "ana.perez@example.com";
   ```

   Las comillas dobles son obligatorias, porque los nombres contienen `@` y `.`. La escritura (`GRANT pg_write_all_data TO "<email>";`) solo se concede si se pide expresamente.

   > **Ejecuta cada bloque por separado.** Cloud SQL Studio ejecuta todo lo seleccionado en una transacción: si una sentencia falla, aborta todas (*All statements are aborted*) y ninguna se aplica, aunque las anteriores fueran correctas.
5. Las personas que se añadan más tarde a `db_studio_users` necesitan, tras su `apply`, solo su `GRANT`.
6. **Antes de quitar a una persona de `db_studio_users`**, revoca sus privilegios SQL desde Cloud SQL Studio como `postgres`. Cloud SQL no borra un usuario de PostgreSQL que tenga privilegios concedidos, así que, si no se revocan, el `apply` que lo elimina falla:

   ```sql
   REVOKE pg_read_all_data FROM "ana.perez@example.com";
   REVOKE pg_write_all_data FROM "ana.perez@example.com";   -- solo si se le dio escritura
   ```

   Revoca también cualquier otro `GRANT` que se le hubiera dado. Después, quítala de `envs/dev/terraform.tfvars` y repite `plan`/`apply`.
7. **Al terminar, inutiliza la contraseña de `postgres`.** Cloud SQL no permite dejar al usuario integrado sin contraseña ni conviene borrarlo, así que se sustituye por una aleatoria que nadie conoce:

   ```bash
   gcloud sql users set-password postgres --instance=turnix-dev-db \
     --project turnix-dev-example --password="$(openssl rand -base64 32)"
   ```

   El valor se genera al vuelo y no se guarda (en el historial de la shell queda `$(openssl ...)`, no el valor). Cuando haga falta otra vez `postgres` (puntos 5 y 6), se fija una contraseña nueva con `--prompt-for-password` como en el punto 1, se hace el cambio y se vuelve a inutilizar con este comando.

**4. Comprobar que el registro público está desactivado.** Usa la *clave de API web* del proyecto (consola de Firebase → *Configuración del proyecto* → *General*). Es pública, pero no la versiones. Un intento de alta directa contra Firebase debe fallar:

```bash
API_KEY=<clave-de-api-web>
curl -s -X POST "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"prueba@example.com\",\"password\":\"$(openssl rand -base64 18)\",\"returnSecureToken\":true}"
```

La respuesta debe ser un error con `"message": "ADMIN_ONLY_OPERATION"`. Si en su lugar devuelve un `idToken`, el registro sigue abierto. En ese caso, borra la cuenta `prueba@example.com` desde la consola de Firebase y revisa la configuración de Identity Platform antes de continuar.

**5. Comprobar Cloud SQL Studio con un usuario IAM.** Cada persona de `db_studio_users` abre *Cloud SQL Studio* sobre `turnix-dev-db`, elige la base de datos `turnix` y la autenticación IAM con su propio usuario (su email), y ejecuta:

```sql
SELECT 1;
```

Debe obtener el resultado sin introducir ninguna contraseña. Desde ese momento, `postgres` no se usa para nada más (su contraseña queda inutilizada, punto 7 del paso 3). Cloud SQL Studio funciona con la instancia de solo IP privada (acceso privado a servicios): comprobado en `dev` tras el primer `apply` del cambio `auth-database-infra`.

**6. Actualizar la imagen del job de administración.** Terraform ignora la imagen del job, igual que la del servicio. El pipeline del back aún no la actualiza ni aplica las migraciones (*Pendiente*: queda fuera del cambio `back-auth-users`, issue #27). Por eso, cada vez que se publique el back ([4.3](#43-publicar-el-back-en-cloud-run) o [sección 11](#11-despliegue-continuo)) y antes de ejecutar un comando de administración, hay que dar al job la misma imagen que el servicio:

```bash
IMAGE="$(gcloud run services describe turnix-dev-back --region europe-southwest1 \
  --project turnix-dev-example --format='value(spec.template.spec.containers[0].image)')"
gcloud run jobs update turnix-dev-back-admin --image "$IMAGE" \
  --region europe-southwest1 --project turnix-dev-example
```

**7. Aplicar las migraciones en el job.** Tras actualizar la imagen del job (paso 6), y antes de cualquier otro comando de administración, se aplican las migraciones de la base de datos con esa misma imagen, que incluye `alembic.ini` y `alembic/`:

```bash
gcloud run jobs execute turnix-dev-back-admin \
  --region europe-southwest1 --project turnix-dev-example --wait \
  --args="alembic,upgrade,head"
```

Es idempotente: si la base de datos ya está al día, no hace nada. Si falla, el job no reintenta (`max_retries = 0`): el error se lee en Cloud Logging, igual que la salida de cualquier comando de administración ([guía del primer superadministrador](first-superadmin.md#leer-el-enlace-en-cloud-logging)).

Los comandos de administración se ejecutan con `gcloud run jobs execute turnix-dev-back-admin --args=...`, y su salida queda en Cloud Logging. La imagen no define `ENTRYPOINT`, así que el primer elemento de `--args` es el programa (`alembic` o `turnix-back`). Ejemplo completo en la [guía del primer superadministrador](first-superadmin.md#2-crear-el-superadministrador).

**Vuelta atrás.** Revertir el commit del cambio y repetir `plan`/`apply`. La instancia `turnix-dev-db` **no se destruye** porque tiene `deletion_protection = true`: el `apply` que intente borrarla falla. Si de verdad se quiere retirar, se hace a mano y con aprobación explícita: antes hay que desactivar la protección. Identity Platform sigue activado en el proyecto aunque se retire su configuración de Terraform.

### 4.5. App web de Firebase para el inicio de sesión del front

El cambio `front-auth` (issue #28) añade al módulo [`hosting`](../../arch/modules/hosting/README.md) la **app web de Firebase** del front (`google_firebase_web_app`, `display_name` = `site_id`, normalmente `turnix-dev-web`, y `deletion_policy = "ABANDON"`: si el recurso se destruye por error, la app y su API key siguen existiendo en Firebase). De su configuración salen la API key web y el `authDomain` que el build del front necesita para Firebase Auth, expuestos como salidas `firebase_api_key` (`sensitive`) y `firebase_auth_domain` de `envs/dev`. Son configuración **pública** (van en el bundle): `sensitive` solo evita que la API key se imprima en planes y registros.

Este `apply` va **antes** del siguiente despliegue del front, porque sin esos valores ni `front/scripts/deploy.sh` ([sección 5](#5-publicar-el-front)) ni `deploy-front.yml` ([sección 11](#11-despliegue-continuo)) publican nada. Lo ejecuta el humano, con aprobación explícita:

```bash
cd arch
terraform -chdir=envs/dev plan -out=tfplan   # esperado con lo anterior ya aplicado: Plan: 1 to add, 0 to change, 0 to destroy (la app web)
terraform -chdir=envs/dev apply tfplan       # solo con aprobación explícita (lo ejecuta el humano)
terraform -chdir=envs/dev output -raw firebase_auth_domain   # p. ej. turnix-dev-example.firebaseapp.com
terraform -chdir=envs/dev output -raw firebase_api_key       # no la pegues en issues, PRs ni chats
```

El recuento con el estado vacío está en [`arch/envs/dev/README.md`](../../arch/envs/dev/README.md) y en [`arch/envs/dev/tests/import_test.sh`](../../arch/envs/dev/tests/import_test.sh). Si el plan muestra cambios o destrucciones, no se aplica. La configuración de la app se lee en el `apply`, así que el `authDomain` no se ve en el plan. Después, crear las variables `FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN` del entorno `dev` de GitHub ([11.3](#113-entorno-dev-de-github-y-sus-variables)) **antes del siguiente merge en `main`**.

## 5. Publicar el front

[`front/scripts/deploy.sh`](../../front/scripts/deploy.sh) recibe `<project_id> <site_id> [app_env]` y:

1. Valida los argumentos, exige en el entorno `VITE_API_BASE_URL` (URL pública del back) y la configuración web de Firebase Auth (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` y `VITE_FIREBASE_PROJECT_ID`, [4.5](#45-app-web-de-firebase-para-el-inicio-de-sesión-del-front)) y comprueba que `firebase` y `pnpm` están instalados.
2. Ejecuta `pnpm build` con `VITE_APP_ENV=<app_env>` (por defecto `dev`), `VITE_API_BASE_URL` y las tres `VITE_FIREBASE_*`. Todas son configuración **pública** que se incrusta en el bundle (la página de estado, `/estado`, muestra el entorno y el estado del API, y el inicio de sesión usa Firebase Auth); nunca se ponen secretos en variables `VITE_*`. Si el build falla, no publica nada.
3. Asocia el *target* `web` de [`front/firebase.json`](../../front/firebase.json) al site: `firebase target:apply hosting web <site_id> --project <project_id>`. Esto genera `front/.firebaserc`, que está ignorado por git y no se versiona.
4. Publica `front/dist` con `firebase deploy --only hosting:web --project <project_id> --non-interactive`.

`front/firebase.json` reescribe cualquier ruta a `/index.html` (SPA) y fija las cabeceras de caché (`index.html` sin caché, `/assets/**` inmutables). El contenido se publica **fuera del estado de Terraform**: Terraform crea el site y el front publica su build, así que una versión nueva de la app no toca el estado (design D3). Detalle en [`front/README.md`](../../front/README.md).

Desde la carpeta `arch/`, igual que en [`arch/README.md`](../../arch/README.md) (solo con aprobación explícita):

```bash
cd arch
PROJECT_ID=turnix-dev-example
SITE_ID="$(terraform -chdir=envs/dev output -raw site_id)"   # normalmente turnix-dev-web
VITE_API_BASE_URL="$(terraform -chdir=envs/dev output -raw back_url)"   # URL *.run.app del back
VITE_FIREBASE_API_KEY="$(terraform -chdir=envs/dev output -raw firebase_api_key)"
VITE_FIREBASE_AUTH_DOMAIN="$(terraform -chdir=envs/dev output -raw firebase_auth_domain)"
VITE_FIREBASE_PROJECT_ID="$PROJECT_ID"
export VITE_API_BASE_URL VITE_FIREBASE_API_KEY VITE_FIREBASE_AUTH_DOMAIN VITE_FIREBASE_PROJECT_ID
(cd ../front && bash scripts/deploy.sh "$PROJECT_ID" "$SITE_ID")
```

El subshell `( cd ../front && ... )` ejecuta el script desde `front/` y vuelve a `arch/` al terminar. Conviene publicar antes el back ([4.3](#43-publicar-el-back-en-cloud-run)): con la imagen `hello` la página de estado (`/estado`) no podrá mostrar `pong`.

Errores del script, sin llegar a publicar nada:

| Situación | Código de salida | Mensaje |
|---|---|---|
| Faltan `project_id` o `site_id`, o sobran argumentos | `2` | `Uso: deploy.sh <project_id> <site_id> [app_env]` |
| Falta `VITE_API_BASE_URL` en el entorno | `2` | `Error: falta VITE_API_BASE_URL (URL pública del API del back). Ejemplo: ...` |
| Falta `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` o `VITE_FIREBASE_PROJECT_ID` | `2` | `Error: falta <VARIABLE> (configuración web de Firebase Auth; en dev sale de terraform output de arch/envs/dev).` |
| Firebase CLI no instalada | `1` | `Error: no se encuentra la Firebase CLI (firebase). Instálala con: npm install -g firebase-tools` |
| pnpm no disponible | `1` | `Error: no se encuentra pnpm. Actívalo con: corepack enable pnpm` |
| Falla el build | `1` | `Error: el build ha fallado; no se publica nada.` |

## 6. Comprobación

Back (desde `arch/`):

```bash
BACK_URL="$(terraform -chdir=envs/dev output -raw back_url)"
curl -sf "$BACK_URL/health"         # {"status":"ok"}
curl -sf "$BACK_URL/api/v1/ping"    # {"message":"pong","version":"<versión publicada>"}

# CORS: el origen del site está permitido
curl -si -H "Origin: https://${SITE_ID}.web.app" "$BACK_URL/api/v1/ping" | grep -i '^access-control-allow-origin'
```

La última debe devolver `access-control-allow-origin: https://<site_id>.web.app`. Un origen no configurado no recibe esa cabecera.

Front:

```bash
# 1) La página principal responde y su <title> contiene "Turnix"
curl -s "https://${SITE_ID}.web.app" | grep -o '<title>[^<]*'

# 2) Una ruta profunda también devuelve 200 (rewrite SPA ** → /index.html)
curl -s -o /dev/null -w '%{http_code}\n' "https://${SITE_ID}.web.app/cualquier/ruta"
```

La primera debe mostrar un `<title>` con `Turnix`; la segunda, `200`. Si el rewrite de `front/firebase.json` no estuviera aplicado, la ruta profunda daría `404` al recargar. Comprueba la URL del site de Turnix (`turnix-dev-web` o el `site_id` configurado), no la del site por defecto `<project_id>.web.app`. En el navegador, sin sesión cualquier ruta lleva a la pantalla de inicio de sesión. Para comprobar el front contra el back, entra ([Inicio de sesión](#inicio-de-sesión)) y abre `https://<site_id>.web.app/estado`: la página de estado muestra `Turnix`, el entorno `dev` y «API: pong (versión …)», y la consola de las herramientas de desarrollo **no** muestra errores de CORS. La página inicial (`/`) lleva a la aplicación y ya no muestra el estado del API. Si en `/estado` aparece «No se pudo conectar con el API», revisa que el back esté publicado, que `VITE_API_BASE_URL` del build sea `back_url` y que `CORS_ALLOWED_ORIGINS` del servicio incluya el site. Tras el primer despliegue la URL puede tardar unos minutos en servir el contenido.

### Inicio de sesión

Tras publicar el front con la configuración de Firebase (a mano, [sección 5](#5-publicar-el-front), o con `deploy-front.yml`, [11.5](#115-primer-despliegue)), comprueba el login en el navegador con un superadministrador ya creado con la [guía del primer superadministrador](first-superadmin.md) (con su contraseña fijada, [§3](first-superadmin.md#3-fijar-la-contraseña)):

1. Abre `https://<site_id>.web.app/` sin sesión: se muestra la pantalla de inicio de sesión («Accede a Turnix», con el botón «Iniciar sesión» y el enlace «¿Has olvidado tu contraseña?»), sin ningún enlace de registro.
2. Entra con su email y su contraseña: se llega a los Cuadrantes del «Servicio de ejemplo» (`/00000000-0000-4000-8000-000000000001/cuadrantes`), con el menú lateral (Cuadrantes, Plantilla, Equidad y Servicio) y el marcador «En progreso». El servicio es provisional: el back todavía no expone los servicios del usuario ([arquitectura §8.2](../architecture.md#82-navegación-y-layout)).
3. A la derecha de la barra superior, el bloque de usuario muestra «Servicio de ejemplo» y, debajo, el nombre guardado en el back (`GET /api/v1/me`, [verificación de la guía](first-superadmin.md#4-verificación)); en móvil, solo un círculo con sus iniciales. Al pulsarlo se abre un menú con el Servicio, el nombre y «Cerrar sesión».
4. Recarga la página: la sesión se conserva. Abre el menú del bloque de usuario y pulsa «Cerrar sesión»: vuelve al inicio de sesión y `/` deja de ser accesible.
5. Con la sesión iniciada, abre `https://<site_id>.web.app/estado`: muestra el entorno `dev` y «API: pong (versión …)» ([comprobación](#6-comprobación)).

Si en lugar de la aplicación aparece «La aplicación no está configurada», el build se hizo sin alguna `VITE_FIREBASE_*` (revisa [4.5](#45-app-web-de-firebase-para-el-inicio-de-sesión-del-front) y [11.3](#113-entorno-dev-de-github-y-sus-variables)). Si el login funciona pero se ve «Acceso no autorizado», la cuenta existe en Firebase pero no en la base de datos del back o está desactivada (`403` de `/api/v1/me`): repite el alta de la guía del primer superadministrador en el entorno correcto. Si tras entrar se avisa de que no se han podido cargar sus datos, el back no responde a `/api/v1/me` (revisa la comprobación del back de arriba y que `CORS_ALLOWED_ORIGINS` incluya el site).

## 7. Verificación local de calidad (sin credenciales)

Antes de abrir una PR que toque `arch/`, `back/` o `front/`, desde la carpeta `arch/` (sección *Comandos* de [`arch/AGENTS.md`](../../arch/AGENTS.md); la lista completa y comentada está en [`arch/README.md` §8](../../arch/README.md#8-verificación-local-sin-credenciales)):

```bash
cd arch
terraform fmt -check -recursive

# init + validate + test en cada raíz/módulo (mock_provider, command = plan).
# En los módulos el lock no se versiona, así que el init es imprescindible.
for dir in bootstrap modules/hosting modules/ci-identity modules/registry modules/run-service envs/dev; do
  terraform -chdir="$dir" init -backend=false && terraform -chdir="$dir" validate && terraform -chdir="$dir" test
done
bash envs/dev/tests/import_test.sh       # el plan importa Firebase en lugar de crearlo

# tflint: obligatorio pasar --config con ruta absoluta; sin él no se carga
# el ruleset google en los subdirectorios
tflint --init && tflint --recursive --config "$(pwd)/.tflint.hcl"

checkov -d .

shellcheck envs/dev/tests/*.sh scripts/*.sh scripts/tests/*.sh
```

Para el back, desde `back/` (ver [`back/README.md`](../../back/README.md)); son los mismos pasos que el job `back` del CI ([11.1](#111-workflows)):

```bash
cd ../back
uv sync --frozen
uv run ruff check . && uv run ruff format --check .
uv run mypy src
uv run pytest
uv run python -m turnix_back.openapi_export --check   # contrato docs/contracts/openapi.yaml al día
uv run pytest tests/unit/scripts      # solo los tests de scripts/ (back-version.sh y deploy-back.sh con git, docker y gcloud falsos); ya incluidos en el pytest anterior
shellcheck scripts/*.sh               # lint de los scripts de publicación (local; no está en CI)
```

Y para el front, desde `front/` (ver [`front/README.md`](../../front/README.md)):

```bash
cd ../front
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm build
```

`pnpm test` incluye el test de `scripts/deploy.sh` (sin desplegar nada) y `pnpm test:e2e` usa Playwright contra `vite preview` en local, sin tocar ningún entorno real.

`bash envs/dev/tests/import_test.sh` comprueba, en la salida `-verbose` de `envs/dev/tests/import.tftest.hcl`, que el plan importa `module.hosting.google_firebase_project.this` (no lo crea) y que el resumen es `Plan: 1 to import, 1 to add, 0 to change, 0 to destroy.`; los mock providers no pueden importar de verdad, así que no necesita credenciales. Todos los comandos deben terminar en verde; cualquier regla de checkov omitida lleva su justificación en el código (p. ej. `CKV_GCP_62` en `arch/bootstrap/main.tf`).

## 8. Vuelta atrás

Siempre con aprobación explícita del humano. Para el despliegue continuo (desactivar el workflow, revertir una versión publicada o revocar el acceso del pipeline), ver [11.7](#117-vuelta-atrás). De menor a mayor impacto:

1. **Volver a una versión anterior del back** (detalle en [`arch/README.md` §4.1](../../arch/README.md#41-publicar-el-back-en-cloud-run)): dirigir el tráfico a la revisión anterior o republicar una versión previa con el script.

   ```bash
   gcloud run revisions list --service turnix-dev-back --region europe-southwest1 --project turnix-dev-example
   gcloud run services update-traffic turnix-dev-back --to-revisions <revision_anterior>=100 \
     --region europe-southwest1 --project turnix-dev-example
   ```

   O bien republicar la versión anterior con el script **desde un árbol de trabajo en el commit de esa versión** (el script siempre construye la imagen a partir de `back/` del árbol en el que se ejecuta; la versión, si no se indica, se calcula de ese commit):

   ```bash
   git worktree add ../turnix-rollback <sha-bueno>     # desde la raíz del repositorio
   cd ../turnix-rollback
   bash back/scripts/deploy-back.sh turnix-dev-example europe-southwest1   # versión = <X.Y.Z>-<sha7> de <sha-bueno>
   ```

   Si `<sha-bueno>` es anterior al cambio `back-deploy-pipeline`, el script estaba en `arch/scripts/` de ese árbol y su versión por defecto era el commit corto; en ese caso, usa la ruta de ese árbol y pasa la versión explícita.

   > Tras un `update-traffic` a una revisión concreta, la siguiente publicación con `deploy-back.sh` crea una revisión nueva, pero el tráfico puede seguir fijado en la anterior; compruébalo con `gcloud run services describe turnix-dev-back --region europe-southwest1 --project turnix-dev-example` y, si hace falta, devuélvelo a la última con `gcloud run services update-traffic turnix-dev-back --to-latest --region europe-southwest1 --project turnix-dev-example`.

2. **Dejar de servir el front** (el site y la infraestructura se mantienen):

   ```bash
   firebase hosting:disable --site <site_id> --project turnix-dev-example
   ```

   Para volver a servirlo basta con repetir la [publicación](#5-publicar-el-front).

3. **Eliminar la infraestructura de `dev`** gestionada por Terraform:

   ```bash
   cd arch
   terraform -chdir=envs/dev plan -destroy -out=tfplan-destroy   # revisar qué se destruye
   terraform -chdir=envs/dev apply tfplan-destroy
   ```

   - El site `turnix-dev-web` **se borra de verdad**: `google_firebase_hosting_site` usa `deletion_policy = "DELETE"` (valor por defecto del provider, que el módulo no cambia), así que el destroy elimina el site y su contenido publicado. Como `site_id` es global, puede que no vuelva a estar disponible enseguida para recrearlo.
   - El site por defecto `<project_id>` no está en el estado de Terraform y no se toca.
   - El servicio `turnix-dev-back` (`deletion_protection = false` en `dev`), su service account y el repositorio `turnix-dev-images` **con sus imágenes** también se borran.
   - La instancia de Cloud SQL `turnix-dev-db` tiene `deletion_protection = true`: el destroy falla al llegar a ella y no se borra ni la instancia ni sus datos. Retirarla exige desactivar antes la protección con un cambio revisado y aprobación explícita ([4.4](#44-autenticación-y-base-de-datos-pasos-manuales)). Identity Platform sigue activado en el proyecto aunque se destruya su configuración.
   - Revisa en el plan qué acción aparece para `module.hosting.google_firebase_project.this` antes de aplicar.
   - Las APIs habilitadas por el bootstrap no se deshabilitan (`disable_on_destroy = false`).

4. **Bootstrap:** el bucket de estado **no se destruye** (`prevent_destroy = true`, `force_destroy = false`). Eliminarlo exigiría un cambio de código revisado en una PR y no forma parte de esta guía.

## 9. Si se pierde el estado local del bootstrap

Los recursos reales siguen existiendo; solo se ha perdido el `terraform.tfstate` local. No hay riesgo inmediato: `arch/envs/dev` sigue funcionando porque solo necesita el bucket.

- Volver a ejecutar `terraform apply` del bootstrap **sin estado** no sirve: las APIs se reconcilian sin problema, pero la creación del bucket `turnix-dev-tfstate` falla porque ya existe.
- Para recuperar la gestión con Terraform, se reimportan los recursos en un estado local nuevo (con aprobación explícita; `import` solo modifica el estado, no los recursos):

  ```bash
  cd arch
  # bootstrap/terraform.tfvars con los mismos valores que el apply original
  terraform -chdir=bootstrap init
  terraform -chdir=bootstrap import google_storage_bucket.tfstate turnix-dev-example/turnix-dev-tfstate
  for api in serviceusage cloudresourcemanager storage firebase firebasehosting iam iamcredentials sts run artifactregistry identitytoolkit sqladmin servicenetworking compute; do
    terraform -chdir=bootstrap import "google_project_service.base[\"${api}.googleapis.com\"]" "turnix-dev-example/${api}.googleapis.com"
  done
  terraform -chdir=bootstrap plan    # debe indicar "No changes"
  ```

- Si el `plan` muestra diferencias, no se aplica nada: se revisa con el humano antes de continuar.
- Después, guarda una copia del nuevo `terraform.tfstate` fuera del repositorio.

## 10. Resolución de problemas

### 10.1. `Error 403: The billing account for the owning project is disabled in state absent, accountDisabled`

Aparece al crear `google_storage_bucket.tfstate` en el `apply` del bootstrap. **Causa:** el proyecto no tiene facturación activa (típico de un proyecto Spark creado desde la consola de Firebase). **Solución:** vincular una cuenta de facturación como en la [sección 2.4](#24-facturación-activa-plan-blaze) y repetir el bootstrap como se explica en [10.3](#103-apply-del-bootstrap-a-medias).

### 10.2. `FAILED_PRECONDITION ... Cloud billing quota exceeded` al vincular la facturación

Aparece en `gcloud billing projects link`. **Causa:** cada cuenta de facturación admite un número limitado de proyectos **vinculados**, y ya se ha alcanzado. Opciones:

1. **Desvincular un proyecto en desuso** de esa cuenta; libera el hueco al momento:

   ```bash
   gcloud billing projects list --billing-account=<ACCOUNT_ID>   # ver qué proyectos están vinculados
   gcloud billing projects unlink <proyecto-en-desuso>
   ```

   > **Atención:** desvincular la facturación **detiene los servicios de pago** de ese proyecto. Asegúrate de que de verdad está en desuso.

   Borrar el proyecto **no** libera el hueco de inmediato: queda 30 días pendiente de eliminación y sigue contando. Si se va a borrar, desvincúlalo antes.
2. **Pedir un aumento de cuota** en <https://support.google.com/code/contact/billing_quota_increase>.
3. **Crear otra cuenta de facturación** y vincular el proyecto a ella.

### 10.3. `apply` del bootstrap a medias

Si el `apply` del bootstrap falla a mitad (p. ej. por el error de [10.1](#101-error-403-the-billing-account-for-the-owning-project-is-disabled-in-state-absent-accountdisabled)), el estado local (`arch/bootstrap/terraform.tfstate`) **conserva lo que sí se creó** (por ejemplo, las APIs habilitadas). Para continuar:

1. Corrige la causa (p. ej. vincula la facturación).
2. Genera un plan **nuevo**; el `tfplan` anterior queda obsoleto y no debe reutilizarse:

   ```bash
   cd arch
   terraform -chdir=bootstrap plan -out=tfplan   # solo muestra lo pendiente, p. ej. "1 to add" (el bucket)
   terraform -chdir=bootstrap apply tfplan       # solo con aprobación explícita
   ```

No borres el `terraform.tfstate` local para "empezar de cero": perderías el registro de lo ya creado (ver [sección 9](#9-si-se-pierde-el-estado-local-del-bootstrap)).

## 11. Despliegue continuo

Desde el cambio `front-deploy-pipeline` (issue #5), las Pull Requests ejecutan las comprobaciones del front y cada push a `main` publica el front en el site de `dev` sin intervención manual ni credenciales personales. Desde `back-skeleton` (issue #6), las PR ejecutan también las comprobaciones del back y el despliegue del front exige la URL del back (`BACK_API_URL`). Desde `back-deploy-pipeline` (issue #16), cada push a `main` publica también el back en `turnix-dev-back` con su propio workflow, independiente del del front y en paralelo con él. Desde `front-auth` (issue #28), el despliegue del front exige además la configuración web de Firebase Auth (`FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN`). Decisión y alternativas en el [ADR 0001](../adr/0001-ci-cd-github-actions-wif.md); visión general y diagrama en [`docs/architecture.md` §7](../architecture.md#7-despliegue-continuo). La publicación manual del front ([sección 5](#5-publicar-el-front)) y del back ([4.3](#43-publicar-el-back-en-cloud-run)) sigue disponible.

### 11.1. Workflows

| Workflow | Se dispara con | Qué hace |
|---|---|---|
| [`front-checks.yml`](../../.github/workflows/front-checks.yml) | `workflow_call` (lo llaman los otros dos) | Única definición de las comprobaciones del front, en `front/`: Node 22, `corepack enable pnpm`, `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm exec playwright install --with-deps chromium` y `pnpm test:e2e` (incluye accesibilidad). Job `front`. |
| [`back-checks.yml`](../../.github/workflows/back-checks.yml) | `workflow_call` (lo llaman `ci.yml` y `deploy-back.yml`) | Única definición de las comprobaciones del back, en `back/`: `astral-sh/setup-uv` (fijado por SHA), `uv sync --frozen`, `ruff check`, `ruff format --check`, `mypy src`, `pytest` y `python -m turnix_back.openapi_export --check` (contrato [`docs/contracts/openapi.yaml`](../contracts/README.md) al día). Job `back`. Solo `contents: read`; nunca despliega. |
| [`ci.yml`](../../.github/workflows/ci.yml) | `pull_request` contra `develop` y `main` | Job `front` (llama a `front-checks.yml`), job `back` (llama a `back-checks.yml`) y job `workflows`, que valida los propios workflows: `actionlint` (release 1.7.12 fijada y comprobada por SHA-256), el test estructural [`.github/tests/test_workflows.py`](../../.github/tests/test_workflows.py), los tests de [`verify-site.sh`](../../.github/tests/verify_site_test.sh) y de [`verify-back.sh`](../../.github/tests/verify_back_test.sh) y `shellcheck`. Solo `contents: read`: no obtiene credenciales de Google Cloud ni despliega. Un push nuevo a la PR cancela la ejecución anterior. |
| [`deploy-front.yml`](../../.github/workflows/deploy-front.yml) | `push` a `main` (merge de `release/*` o `hotfix/*`) y `workflow_dispatch` | Job `checks` (llama a `front-checks.yml`) y, solo si pasa, job `deploy` en el entorno `dev` de GitHub: comprueba las siete variables que usa (`GCP_PROJECT_ID`, `FIREBASE_SITE_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_DEPLOY_SERVICE_ACCOUNT`, `BACK_API_URL`, `FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN`), instala dependencias, se autentica con `google-github-actions/auth` por Workload Identity Federation (credenciales de corta duración), instala `firebase-tools` 16.0.1, publica con `front/scripts/deploy.sh "$GCP_PROJECT_ID" "$FIREBASE_SITE_ID" dev` (con `VITE_API_BASE_URL` = `vars.BACK_API_URL`, `VITE_FIREBASE_API_KEY` = `vars.FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` = `vars.FIREBASE_AUTH_DOMAIN` y `VITE_FIREBASE_PROJECT_ID` = `vars.GCP_PROJECT_ID`) y verifica el site con [`.github/scripts/verify-site.sh`](../../.github/scripts/verify-site.sh). |
| [`deploy-back.yml`](../../.github/workflows/deploy-back.yml) | `push` a `main` (merge de `release/*` o `hotfix/*`) y `workflow_dispatch` | Job `checks` (llama a `back-checks.yml`) y, solo si pasa, job `deploy` en el entorno `dev` de GitHub (timeout de 20 min): comprueba las cinco variables que usa (`GCP_PROJECT_ID`, `GCP_REGION`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` y `BACK_API_URL`), hace *checkout*, calcula la versión con [`back/scripts/back-version.sh`](../../back/scripts/back-version.sh) (`<X.Y.Z>-<sha7>`, exportada como `BACK_VERSION`), se autentica con `google-github-actions/auth` por Workload Identity Federation con la service account `turnix-dev-back-deploy`, instala `gcloud` con `google-github-actions/setup-gcloud`, configura Docker para `<región>-docker.pkg.dev`, publica con [`back/scripts/deploy-back.sh`](../../back/scripts/deploy-back.sh) `"$GCP_PROJECT_ID" "$GCP_REGION" "$BACK_VERSION"` y verifica con [`.github/scripts/verify-back.sh`](../../.github/scripts/verify-back.sh) `"$BACK_API_URL" "$BACK_VERSION"`. |

- En cada workflow de despliegue, `deploy` es el único job con `id-token: write`. Todas las acciones de terceros están fijadas por SHA de commit.
- Concurrencia por componente y sin cancelación: `deploy-front-dev` para el front y `deploy-back-dev` para el back. Un despliegue en curso nunca se cancela y el siguiente del mismo componente espera a que termine; front y back no se esperan entre sí, y el fallo de uno no impide el otro. Puede haber una ventana corta con front nuevo y back anterior (o viceversa), aceptada en el design de `back-deploy-pipeline`.
- La versión del back se calcula una sola vez y se pasa explícitamente a la publicación y a la verificación, así que ambas usan exactamente el mismo valor (imagen `back:<X.Y.Z>-<sha7>` y `APP_VERSION` que devuelve `/api/v1/ping`). Dos commits con la misma `version` (p. ej. un *hotfix* sin subirla) publican imágenes distintas, `back:0.3.0-3f2c1ab` y `back:0.3.0-9d0e4f2`.
- `verify-site.sh <url_base>` pide la raíz y `/cualquier/ruta` y exige HTTP 200 y `Turnix` en el `<title>`, con hasta 6 intentos separados 10 s para absorber la propagación de la CDN (ajustables con `VERIFY_SITE_ATTEMPTS` y `VERIFY_SITE_DELAY`).
- `verify-back.sh <url_base> <version>` exige en cada intento que `/health` responda HTTP 200 y que `/api/v1/ping` responda HTTP 200 con `version` igual a la publicada, con hasta 10 intentos separados 6 s (Cloud Run puede tardar en servir la nueva revisión o arrancar en frío; ajustables con `VERIFY_BACK_ATTEMPTS` y `VERIFY_BACK_DELAY`). Si se agotan, falla indicando la URL y el código recibido o la versión esperada y la recibida.
- La identidad de despliegue ([`arch/modules/ci-identity/`](../../arch/modules/ci-identity/README.md)) solo acepta tokens del repositorio con el id numérico configurado **y** de `refs/heads/main`. Cada componente suplanta su propia service account: `turnix-dev-front-deploy` solo tiene `roles/firebasehosting.admin` y `roles/serviceusage.serviceUsageConsumer` (de proyecto); `turnix-dev-back-deploy` solo tiene roles **de recurso**, concedidos en [`arch/envs/dev/`](../../arch/envs/dev/README.md): `roles/artifactregistry.writer` sobre `turnix-dev-images`, `roles/run.developer` sobre `turnix-dev-back` y `roles/iam.serviceAccountUser` sobre la service account de ejecución `turnix-dev-back`. Ninguna tiene roles primitivos y no existe ninguna clave de service account.

### 11.2. Requisitos (los aplica el humano)

Con aprobación explícita y tras revisar cada plan:

1. **Re-aplicar el bootstrap** para habilitar `iam`, `iamcredentials` y `sts` ([sección 3](#3-bootstrap-una-sola-vez-por-proyecto), *Re-aplicar al añadir APIs*). Plan esperado: 3 altas de `google_project_service.base[...]`, sin cambios en el bucket.
2. **Aplicar `arch/envs/dev`** con `github_repository_id` en `terraform.tfvars` ([sección 4](#4-entorno-dev-init-plan-y-apply)). El id numérico del repositorio se obtiene con:

   ```bash
   gh api repos/<owner>/<repo> --jq .id     # p. ej. 123456789 (valor ficticio)
   ```

   Plan esperado si el site ya existe: `6 to add, 0 to change, 0 to destroy` (pool `turnix-dev-github`, proveedor `github`, service account `turnix-dev-front-deploy`, binding `workloadIdentityUser` y 2 roles de proyecto).
3. **Back (`back-skeleton`):** re-aplicar el bootstrap para `run` y `artifactregistry` (`2 to add`), aplicar `envs/dev` (las 4 altas del back, [4.2](#42-pasos)), publicar el back ([4.3](#43-publicar-el-back-en-cloud-run)) y crear la variable `BACK_API_URL` ([11.3](#113-entorno-dev-de-github-y-sus-variables)) **antes del siguiente merge en `main`**.
4. **Despliegue continuo del back (`back-deploy-pipeline`):** aplicar `arch/envs/dev` ([4.2](#42-pasos)). Solo crea recursos; plan esperado con lo anterior ya aplicado:

   ```bash
   cd arch
   terraform -chdir=envs/dev plan -out=tfplan   # esperado: Plan: 5 to add, 0 to change, 0 to destroy
   terraform -chdir=envs/dev apply tfplan       # solo con aprobación explícita (lo ejecuta el humano)
   ```

   Las 5 altas son la service account `turnix-dev-back-deploy` (`module.ci_identity`), su binding `roles/iam.workloadIdentityUser` para el `principalSet` del repositorio y sus 3 bindings de recurso: `google_artifact_registry_repository_iam_member.back_deploy_writer` (`roles/artifactregistry.writer` sobre `turnix-dev-images`), `google_cloud_run_v2_service_iam_member.back_deploy_developer` (`roles/run.developer` sobre `turnix-dev-back`) y `google_service_account_iam_member.back_deploy_act_as` (`roles/iam.serviceAccountUser` sobre la SA `turnix-dev-back`). Ningún `google_project_iam_member` nuevo. Si el plan muestra cambios o destrucciones, no se aplica. Después, crear `GCP_REGION` y `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` ([11.3](#113-entorno-dev-de-github-y-sus-variables)) **antes del siguiente merge en `main`**.
5. **Inicio de sesión del front (`front-auth`):** aplicar `arch/envs/dev` para crear la app web de Firebase ([4.5](#45-app-web-de-firebase-para-el-inicio-de-sesión-del-front); plan esperado con lo anterior ya aplicado: `1 to add, 0 to change, 0 to destroy`) y crear `FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN` ([11.3](#113-entorno-dev-de-github-y-sus-variables)) **antes del siguiente merge en `main`**.

### 11.3. Entorno `dev` de GitHub y sus variables

Los jobs `deploy` de `deploy-front.yml` y `deploy-back.yml` leen los identificadores de variables del **entorno** `dev` de GitHub (`vars.*`). No son secretos, pero no se versionan en el código.

1. Crear el entorno `dev`: en GitHub, *Settings* → *Environments* → *New environment* → `dev`, o con la CLI:

   ```bash
   gh api -X PUT "repos/{owner}/{repo}/environments/dev"
   ```

   Recomendado: en *Deployment branches and tags*, limitar el entorno a la rama `main` (*Selected branches and tags*). Es una segunda barrera además de la condición de la federación.

2. Copiar las salidas de Terraform a las nueve variables (siete las usa `deploy-front.yml` y cinco `deploy-back.yml`; tres son comunes), desde la carpeta `arch/` y con la sesión de `gh` en el repositorio:

   | Variable (entorno `dev`) | Origen | La usa |
   |---|---|---|
   | `GCP_PROJECT_ID` | `project_id` de `envs/dev/terraform.tfvars` | front y back |
   | `FIREBASE_SITE_ID` | `terraform output -raw site_id` | front |
   | `GCP_WORKLOAD_IDENTITY_PROVIDER` | `terraform output -raw workload_identity_provider` | front y back |
   | `GCP_DEPLOY_SERVICE_ACCOUNT` | `terraform output -raw deploy_service_account_email` | front |
   | `GCP_REGION` | `terraform output -raw region` | back |
   | `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` | `terraform output -raw back_deploy_service_account_email` | back |
   | `BACK_API_URL` | `terraform output -raw back_url` (crearla tras la primera publicación del back, [4.3](#43-publicar-el-back-en-cloud-run)) | front (build) y back (verificación) |
   | `FIREBASE_API_KEY` | `terraform output -raw firebase_api_key` (tras el `apply` de [4.5](#45-app-web-de-firebase-para-el-inicio-de-sesión-del-front)) | front (build, `VITE_FIREBASE_API_KEY`) |
   | `FIREBASE_AUTH_DOMAIN` | `terraform output -raw firebase_auth_domain` (tras el `apply` de [4.5](#45-app-web-de-firebase-para-el-inicio-de-sesión-del-front)) | front (build, `VITE_FIREBASE_AUTH_DOMAIN`) |

   `GCP_PROJECT_ID` llega además al build del front como `VITE_FIREBASE_PROJECT_ID`. `FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN` son **variables, no secretos**: la API key web de Firebase es un identificador público que va en el bundle (la protección la dan Firebase Auth, el registro desactivado y la autorización del back). Aun así, no se versiona ni se pega en issues o PRs.

   ```bash
   cd arch
   gh variable set GCP_PROJECT_ID --env dev --body "turnix-dev-example"
   gh variable set FIREBASE_SITE_ID --env dev --body "$(terraform -chdir=envs/dev output -raw site_id)"
   gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --env dev --body "$(terraform -chdir=envs/dev output -raw workload_identity_provider)"
   gh variable set GCP_DEPLOY_SERVICE_ACCOUNT --env dev --body "$(terraform -chdir=envs/dev output -raw deploy_service_account_email)"
   gh variable set BACK_API_URL --env dev --body "$(terraform -chdir=envs/dev output -raw back_url)"
   # Despliegue del back (back-deploy-pipeline), tras el apply de 11.2 paso 4
   gh variable set GCP_REGION --env dev --body "$(terraform -chdir=envs/dev output -raw region)"
   gh variable set GCP_BACK_DEPLOY_SERVICE_ACCOUNT --env dev --body "$(terraform -chdir=envs/dev output -raw back_deploy_service_account_email)"
   # Inicio de sesión del front (front-auth), tras el apply de 4.5
   gh variable set FIREBASE_API_KEY --env dev --body "$(terraform -chdir=envs/dev output -raw firebase_api_key)"
   gh variable set FIREBASE_AUTH_DOMAIN --env dev --body "$(terraform -chdir=envs/dev output -raw firebase_auth_domain)"
   gh variable list --env dev     # deben aparecer las nueve
   ```

   Formato esperado (valores ficticios): `GCP_WORKLOAD_IDENTITY_PROVIDER` = `projects/<número-de-proyecto>/locations/global/workloadIdentityPools/turnix-dev-github/providers/github`, `GCP_DEPLOY_SERVICE_ACCOUNT` = `turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com`, `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` = `turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com`, `GCP_REGION` = `europe-southwest1`, `BACK_API_URL` = `https://turnix-dev-back-abc123-no.a.run.app` y `FIREBASE_AUTH_DOMAIN` = `turnix-dev-example.firebaseapp.com`. Las variables de proveedor y región son las mismas para los dos pipelines; cada uno usa su propia service account.

   > **Orden:** `BACK_API_URL` se crea después de publicar el back por primera vez, y `GCP_REGION` y `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` después del `apply` de [11.2](#112-requisitos-los-aplica-el-humano) (paso 4), y `FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN` después del `apply` de [4.5](#45-app-web-de-firebase-para-el-inicio-de-sesión-del-front) (paso 5 de 11.2); todas **antes del siguiente merge en `main`**. Si falta alguna, el job `deploy` del workflow que la usa falla en *Comprobar variables del entorno dev*, antes de autenticarse en Google Cloud, con `::error::Falta la variable '<NOMBRE>' en el entorno 'dev' de GitHub` ([11.6](#116-diagnóstico)). Si cambia la URL del back, se actualiza la variable y se vuelve a publicar el front.

La misma tabla está en el [README de `envs/dev`](../../arch/envs/dev/README.md#salidas--variables-del-entorno-dev-de-github).

### 11.4. Protección recomendada de `develop` y `main`

No se automatiza: la configura el humano en *Settings* → *Branches* (o *Rules* → *Rulesets*) para `develop` y `main`:

- Exigir Pull Request antes de mergear (coherente con GitFlow y los hooks de `.githooks/`).
- Exigir que pasen los *status checks* de `ci.yml` y que la rama esté al día.
- Bloquear *force push* y borrado de la rama.

**Nombres de los checks.** Los checks requeridos se seleccionan por el nombre del job tal como lo publica GitHub. Para un job que llama a un workflow reutilizable, GitHub lo nombra `<job que llama> / <job del workflow llamado>`; como en `ci.yml` el job `front` llama a `front-checks.yml` (cuyo job también se llama `front`) y el job `back` llama a `back-checks.yml` (cuyo job se llama `back`), los nombres **previstos** son:

| Check previsto | Job |
|---|---|
| `front / front` | `ci.yml` → `front` → `front-checks.yml` → `front` |
| `back / back` | `ci.yml` → `back` → `back-checks.yml` → `back` |
| `workflows` | `ci.yml` → `workflows` |

Con el despliegue continuo del back, `back / back` es especialmente importante: las mismas comprobaciones (`back-checks.yml`) son la puerta de `deploy-back.yml` en `main`, así que exigirlas en las PR evita mergear una `release/*` o `hotfix/*` cuyo despliegue del back se pararía en `checks`. El nombre `back / back` es el **previsto** y debe confirmarse como se indica abajo. El job `checks` de los workflows de despliegue (que GitHub mostrará previsiblemente como `checks / front` o `checks / back`) solo se ejecuta en `push` a `main` y **no** debe marcarse como requerido para las PR.

> **Confírmalos en la primera PR** que ejecute `ci.yml` (pestaña *Checks* de la PR, o `gh pr checks <nº>`) antes de marcarlos como requeridos: GitHub solo ofrece en el buscador de checks los que ya se han ejecutado alguna vez, y la interfaz puede mostrarlos con el prefijo del workflow (`ci / ...`) sin que ese prefijo forme parte del nombre que hay que exigir.

### 11.5. Primer despliegue

Cada workflow de despliegue solo existe en `main` cuando llega allí con la primera `release/*` (o `hotfix/*`) que lo incluya; para `deploy-back.yml`, la primera release posterior al merge de `back-deploy-pipeline` en `develop` (mergear la PR en `develop` no despliega nada). A partir de ese momento:

- **Automático:** el propio merge de esa `release/*` en `main` dispara el workflow.
- **Manual:** relanzarlo sobre `main` (solo funciona con `--ref main`; desde otra rama la federación rechaza el token):

  ```bash
  gh workflow run deploy-front.yml --ref main
  gh run list --workflow deploy-front.yml --limit 5
  gh run watch      # elegir la ejecución en curso
  ```

Comprueba que `checks` y `deploy` terminan en verde, que el paso *Verificar el site publicado* muestra `==> Site verificado: https://<site_id>.web.app` y, si quieres, repite la [comprobación](#6-comprobación) a mano. Tras el primer despliegue con `front-auth`, comprueba además el [inicio de sesión](#inicio-de-sesión) con el superadministrador de la [guía del primer superadministrador](first-superadmin.md). El entorno `dev` de GitHub muestra el enlace al site del último despliegue. Si algo falla, ver [11.6](#116-diagnóstico).

**Back.** Antes del primer despliegue automático deben estar hechos los pasos de [11.2](#112-requisitos-los-aplica-el-humano) (incluido el paso 4) y creadas las cinco variables que usa `deploy-back.yml` (de las nueve) de [11.3](#113-entorno-dev-de-github-y-sus-variables). El merge de la `release/*` en `main` dispara `deploy-back.yml` en paralelo con `deploy-front.yml`; para lanzarlo a mano (también solo con `--ref main`):

```bash
gh workflow run deploy-back.yml --ref main
gh run list --workflow deploy-back.yml --limit 5
gh run watch      # elegir la ejecución en curso
```

Comprueba que `checks` y `deploy` terminan en verde, que *Calcular la versión publicada* muestra `Versión del back: <X.Y.Z>-<sha7>` (p. ej. `0.3.0-3f2c1ab`, con el commit de `main` desplegado) y que *Verificar el back publicado* termina con `==> Back verificado: https://turnix-dev-back-abc123-no.a.run.app (0.3.0-3f2c1ab)`. A mano, `curl -sf "$BACK_URL/api/v1/ping"` debe devolver esa misma `version` ([sección 6](#6-comprobación)). El entorno `dev` de GitHub muestra el enlace a `BACK_API_URL`. Relanzar `workflow_dispatch` sobre el mismo commit vuelve a publicar la misma etiqueta con el mismo código.

### 11.6. Diagnóstico

| Síntoma (log del job) | Causa probable | Qué hacer |
|---|---|---|
| Falla `checks` (lint, tests, build o e2e) | El código de `main` no pasa las comprobaciones. | No se despliega nada; el site conserva la versión anterior. Reproducir en local (`pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e` en `front/`) y corregir con una `hotfix/*`. |
| `deploy-back.yml`: falla `checks` (`ruff`, `mypy`, `pytest` o contrato OpenAPI) | El back de `main` no pasa las comprobaciones. | No se construye ni se publica nada; `turnix-dev-back` conserva la revisión anterior. Reproducir en local con los comandos del back de la [sección 7](#7-verificación-local-de-calidad-sin-credenciales) y corregir con una `hotfix/*`. |
| `::error::Falta la variable '<NOMBRE>' en el entorno 'dev' de GitHub` en *Comprobar variables del entorno dev* | Variable no creada, vacía o creada en otro entorno (típico con `BACK_API_URL` si se mergea en `main` antes de publicar el back, o con `GCP_REGION` / `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` y `FIREBASE_API_KEY` / `FIREBASE_AUTH_DOMAIN` si se mergea antes de crearlas). | Crearla como en [11.3](#113-entorno-dev-de-github-y-sus-variables) y comprobar con `gh variable list --env dev`. |
| `Branch "<rama>" is not allowed to deploy to dev due to environment protection rules` | Ejecución desde una rama distinta de `main` con el entorno limitado a `main`. | Lanzar con `--ref main`. Es el comportamiento esperado. |
| *Autenticación en Google Cloud* (front o back) falla con `unauthorized_client` / `The given credential is rejected by the attribute condition` | El token no cumple la condición del proveedor: viene de otra rama (`workflow_dispatch` con `--ref` distinto de `main`), de un fork u otro repositorio, o `github_repository_id` de `terraform.tfvars` no es el id real del repositorio. | Lanzar desde `main`. Si ocurre desde `main`, comprobar `gh api repos/<owner>/<repo> --jq .id` contra `github_repository_id` y, si difiere, corregirlo y volver a aplicar `envs/dev` (con aprobación). |
| *Autenticación* o el primer comando de Google falla con `Permission 'iam.serviceAccounts.getAccessToken' denied` o `PERMISSION_DENIED` sobre `iamcredentials`/`sts` | Falta el binding `roles/iam.workloadIdentityUser`, las APIs `iamcredentials`/`sts` no están habilitadas (bootstrap sin re-aplicar) o `GCP_WORKLOAD_IDENTITY_PROVIDER`/`GCP_DEPLOY_SERVICE_ACCOUNT` (o `GCP_BACK_DEPLOY_SERVICE_ACCOUNT` en el back) están mal copiadas. Tras un `apply` reciente, IAM puede tardar unos minutos en propagarse. | Revisar [11.2](#112-requisitos-los-aplica-el-humano) y [11.3](#113-entorno-dev-de-github-y-sus-variables); esperar unos minutos y relanzar. |
| *Publicar en Firebase Hosting* falla con `403` / `HTTP Error: 403, The caller does not have permission` o pide un permiso concreto (p. ej. `firebase.projects.get`) | La Firebase CLI con credenciales federadas necesita un permiso no previsto en los dos roles de la service account. | **No** conceder roles a mano (y nunca `Owner`/`Editor`): añadir el rol predefinido mínimo que contenga ese permiso en [`arch/modules/ci-identity/`](../../arch/modules/ci-identity/) mediante un cambio de OpenSpec, aplicar con aprobación y documentarlo (riesgo previsto en el [ADR 0001](../adr/0001-ci-cd-github-actions-wif.md)). |
| *Verificar el site publicado*: `Intento n/6: <url> -> HTTP 404` y al final `Error: la verificación de <url> ha fallado (...)` | La CDN aún no sirve la versión nueva, `FIREBASE_SITE_ID` apunta a otro site, falta el rewrite SPA de `front/firebase.json` (falla la ruta profunda) o el `<title>` ya no contiene `Turnix`. | Ojo: **la versión nueva ya está publicada**. Comprobar a mano con los comandos de la [sección 6](#6-comprobación); si es propagación, basta con esperar; si el site está roto, [volver atrás](#117-vuelta-atrás). |
| `deploy-back.yml`, *Calcular la versión publicada*: `Error: no se ha encontrado version en la sección [project] de back/pyproject.toml.` | `back/pyproject.toml` de `main` sin `version` en `[project]`. | No se construye ninguna imagen. Corregir `back/pyproject.toml` (lo sube `create-release.sh` en cada release) con una `hotfix/*`. |
| `deploy-back.yml`, *Publicar en Cloud Run (dev)*: `docker push` falla con `denied` o `Unauthenticated request` (p. ej. sin el permiso `artifactregistry.repositories.uploadArtifacts`) | Falta `roles/artifactregistry.writer` de `turnix-dev-back-deploy` sobre `turnix-dev-images` (paso 4 de [11.2](#112-requisitos-los-aplica-el-humano) sin aplicar), `GCP_REGION` no es la región del repositorio o falló *Configurar Docker para Artifact Registry*. | Comprobar el `apply` y las variables; tras un `apply` reciente, esperar unos minutos (propagación de IAM) y relanzar. |
| `deploy-back.yml`: `gcloud run services update` falla con `PERMISSION_DENIED` sobre `run.services.get`/`run.services.update` o `iam.serviceaccounts.actAs` | Falta `roles/run.developer` sobre `turnix-dev-back` o `roles/iam.serviceAccountUser` sobre la SA de ejecución `turnix-dev-back`. | Igual que la fila anterior. Si el mensaje pide un permiso **distinto** de los cubiertos por los tres roles (p. ej. `serviceusage.services.use`), **no** conceder roles a mano ni roles de proyecto: añadir el rol mínimo en [`arch/envs/dev/`](../../arch/envs/dev/README.md) mediante un cambio de OpenSpec (riesgo previsto en el design de `back-deploy-pipeline`). |
| `deploy-back.yml`, *Verificar el back publicado*: `Intento n/10: <url>/api/v1/ping -> versión esperada 0.3.0-3f2c1ab, recibida 0.2.0-8ea0e2a` y al final `Error: la verificación del back ha fallado (...)` | El servicio sigue sirviendo la revisión anterior: la nueva aún no recibe tráfico, el tráfico está fijado a una revisión concreta tras un `update-traffic` ([11.7](#117-vuelta-atrás)) o `BACK_API_URL` apunta a otro servicio. | Ojo: **la revisión nueva ya está desplegada**. Revisar con `gcloud run services describe turnix-dev-back --region europe-southwest1 --project turnix-dev-example` a qué revisión va el tráfico; si está fijado, devolverlo con `gcloud run services update-traffic turnix-dev-back --to-latest --region europe-southwest1 --project turnix-dev-example` (con aprobación) y relanzar el workflow. |
| `deploy-back.yml`, *Verificar el back publicado*: `<url>/health -> HTTP 503` (o `000`, o `HTTP 200 pero la respuesta no es un JSON con el campo version`) | La nueva revisión no arranca o no responde a tiempo, o `BACK_API_URL` no es la URL del back. | Revisar los logs de la revisión en Cloud Logging y `curl` a mano ([sección 6](#6-comprobación)); si el back está roto, [volver atrás](#117-vuelta-atrás). |
| El despliegue queda en *Queued* / *Pending* | Hay otro despliegue del mismo componente en curso (`concurrency` sin cancelación) o el entorno `dev` exige aprobación. | Esperar a que termine el anterior o aprobar el despliegue en la ejecución. |

### 11.7. Vuelta atrás

Siempre con aprobación explícita del humano. De menor a mayor impacto:

1. **Parar los despliegues automáticos** (los checks de PR siguen funcionando):

   ```bash
   gh workflow disable deploy-front.yml
   gh workflow enable deploy-front.yml   # para reactivarlos
   gh workflow disable deploy-back.yml
   gh workflow enable deploy-back.yml
   ```

2. **Volver a la versión anterior del site:**
   - Desde la consola de Firebase: *Hosting* → site `turnix-dev-web` (o el `site_id` configurado) → *Historial de versiones* → en la versión buena, *Revertir* (*Rollback*). Es inmediato y no necesita build.
   - O republicar un commit anterior con [`front/scripts/deploy.sh`](../../front/scripts/deploy.sh), con credenciales de usuario como en la [sección 5](#5-publicar-el-front), desde un árbol de trabajo aparte:

     ```bash
     git worktree add ../turnix-rollback <sha-bueno>
     cd ../turnix-rollback/front
     pnpm install --frozen-lockfile
     bash scripts/deploy.sh turnix-dev-example turnix-dev-web
     ```

   Con los despliegues automáticos activos, el siguiente push a `main` volverá a publicar lo que haya en `main`: corrige `main` con una `hotfix/*` o desactiva antes el workflow.

3. **Volver a la versión anterior del back:**
   - Dirigir todo el tráfico a la revisión anterior (inmediato, sin build):

     ```bash
     gcloud run revisions list --service turnix-dev-back --region europe-southwest1 --project turnix-dev-example
     gcloud run services update-traffic turnix-dev-back --to-revisions <revision_anterior>=100 \
       --region europe-southwest1 --project turnix-dev-example
     ```

     El tráfico queda **fijado** a esa revisión: la siguiente publicación crea una revisión nueva que no recibe tráfico, y su verificación fallará con *versión esperada …, recibida …* ([11.6](#116-diagnóstico)). Antes de volver a desplegar, devuélvelo a la última revisión con `gcloud run services update-traffic turnix-dev-back --to-latest --region europe-southwest1 --project turnix-dev-example`.
   - O relanzar [`back/scripts/deploy-back.sh`](../../back/scripts/deploy-back.sh) con la versión anterior, con credenciales de usuario como en [4.3](#43-publicar-el-back-en-cloud-run), desde un árbol de trabajo en el commit bueno (el script construye la imagen a partir del `back/` del árbol en el que se ejecuta, así que la versión y el código coinciden):

     ```bash
     git worktree add ../turnix-rollback <sha-bueno>     # desde la raíz del repositorio
     cd ../turnix-rollback
     bash back/scripts/deploy-back.sh turnix-dev-example europe-southwest1   # versión = <X.Y.Z>-<sha7> de <sha-bueno>
     ```

     Para un `<sha-bueno>` anterior a `back-deploy-pipeline`, el script está en `arch/scripts/` de ese árbol (ver [sección 8](#8-vuelta-atrás)).

   Igual que con el front, el siguiente push a `main` volverá a publicar lo que haya en `main`.

4. **Revocar el acceso del pipeline a Google Cloud** quitando el binding `roles/iam.workloadIdentityUser` de la service account de despliegue del componente (`turnix-dev-front-deploy` o `turnix-dev-back-deploy`). Lo correcto es hacerlo en Terraform ([`arch/modules/ci-identity/`](../../arch/modules/ci-identity/)) con un cambio revisado; en una urgencia puede quitarse a mano y después consolidarse en el código, porque el siguiente `apply` de `envs/dev` lo volvería a crear:

   ```bash
   gcloud iam service-accounts remove-iam-policy-binding \
     turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com \
     --project turnix-dev-example \
     --role roles/iam.workloadIdentityUser \
     --member "principalSet://iam.googleapis.com/projects/<número-de-proyecto>/locations/global/workloadIdentityPools/turnix-dev-github/attribute.repository_id/123456789"
   ```

   Para el back, el mismo comando sobre `turnix-dev-back-deploy@turnix-dev-example.iam.gserviceaccount.com`. Para retirar del todo el pipeline del back: revertir `deploy-back.yml` con un cambio revisado y, con aprobación, eliminar la service account y sus bindings con `terraform apply` de `envs/dev`.

> **Aviso: *soft delete* del pool.** Un pool (o proveedor) de Workload Identity borrado queda **30 días en *soft delete*** y su id no se puede reutilizar: volver a crear `turnix-dev-github` fallaría con *already exists*. Para cortar el acceso, quita el binding (punto 4) en lugar de destruir `module.ci_identity`. Si se llegara a borrar, se recupera con `gcloud iam workload-identity-pools undelete` y se importa, siempre con aprobación. Detalle en el [README del módulo](../../arch/modules/ci-identity/README.md#aviso-soft-delete-del-pool).

### 11.8. Verificación local de los workflows (sin credenciales)

Antes de abrir una PR que toque `.github/`, desde la raíz del repositorio (con `actionlint` 1.7.12, `shellcheck` y PyYAML instalados):

```bash
actionlint
python3 -m unittest discover -s .github/tests -p 'test_*.py'
bash .github/tests/verify_site_test.sh
bash .github/tests/verify_back_test.sh     # verify-back.sh con curl falso
shellcheck .github/scripts/*.sh .github/tests/*.sh
```

Son los mismos pasos que ejecuta el job `workflows` de `ci.yml`. Los scripts de `back/scripts/` que usa `deploy-back.yml` se prueban con pytest (también sin credenciales; forman parte de `uv run pytest`, así que `back-checks.yml` los ejecuta en cada PR y como puerta del despliegue):

```bash
(cd back && uv run pytest tests/unit/scripts)   # test_back_version.py y test_deploy_back.py: <X.Y.Z>-<sha7>, solo la version de [project], error sin version, docker/gcloud/git falsos
bash .github/tests/verify_back_test.sh          # verify-back.sh: /health, versión de /api/v1/ping y reintentos
```

## 12. Referencias

- Cambio de OpenSpec: [`openspec/changes/archive/2026-12-29-gcp-static-deploy/`](../../openspec/changes/archive/2026-12-29-gcp-static-deploy/) (`proposal.md`, `design.md`, `tasks.md`).
- Cambio de OpenSpec del despliegue continuo: [`openspec/changes/archive/2026-12-29-front-deploy-pipeline/`](../../openspec/changes/archive/2026-12-29-front-deploy-pipeline/) (`proposal.md`, `design.md`, `tasks.md`).
- Cambio de OpenSpec del esqueleto del back: [`openspec/changes/archive/2026-12-29-back-skeleton/`](../../openspec/changes/archive/2026-12-29-back-skeleton/) (`proposal.md`, `design.md`, `tasks.md`).
- Cambio de OpenSpec del despliegue continuo del back: `back-deploy-pipeline` (en `openspec/changes/` mientras está en curso; en `openspec/changes/archive/` una vez archivado).
- Contratos entre componentes: [`docs/contracts/README.md`](../contracts/README.md).
- Decisión de CI/CD: [ADR 0001](../adr/0001-ci-cd-github-actions-wif.md).
- Cambio de OpenSpec de Firebase Auth, la red privada y Cloud SQL: `auth-database-infra` (en `openspec/changes/` mientras está en curso; en `openspec/changes/archive/` una vez archivado).
- Acceso privado a la base de datos sin contraseñas: [ADR 0003](../adr/0003-acceso-privado-base-de-datos.md).
- Cambio de OpenSpec del inicio de sesión del front: `front-auth` (en `openspec/changes/` mientras está en curso; en `openspec/changes/archive/` una vez archivado). Sesión y acceso en el front: [`docs/architecture.md` §8.1](../architecture.md#81-sesión-y-acceso-en-el-front).
- Alta del primer superadministrador de un entorno: [`docs/guides/first-superadmin.md`](first-superadmin.md).
- Reglas de infraestructura: [`arch/AGENTS.md`](../../arch/AGENTS.md).
- Arquitectura de despliegue: [`docs/architecture.md`](../architecture.md).
