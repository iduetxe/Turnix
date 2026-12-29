# Guía de despliegue del entorno `dev`

Procedimiento completo para desplegar el entorno `dev` de Turnix en Google Cloud con Firebase Hosting y publicar en él la aplicación web (`front/`) (cambio de OpenSpec `gcp-static-deploy`, specs `web-hosting` y `web-app-shell`, issue #1), y la configuración del despliegue continuo con GitHub Actions (cambio `front-deploy-pipeline`, spec `continuous-delivery`, issue #5; ver [sección 11](#11-despliegue-continuo)), y el back (`back/`, FastAPI) en Cloud Run con su imagen en Artifact Registry (cambio `back-skeleton`, specs `api-service`, `api-contract`, `api-deployment` y `web-api-status`, issue #6; ver [4.3](#43-publicar-el-back-en-cloud-run)).

> **Esta guía la ejecuta una persona.** `terraform apply`, `terraform destroy`, `terraform import`, `firebase deploy`, la publicación del back (`docker push`, `gcloud run services update` / `update-traffic`) y los cambios de configuración de GitHub (entornos, variables, protección de ramas, activar o desactivar workflows) modifican recursos reales: solo se ejecutan con aprobación explícita del humano responsable. Los agentes de IA solo pueden ejecutar `validate`, `test` y `plan` (ver [`AGENTS.md`](../../AGENTS.md), sección 5, *Infraestructura*).

En los ejemplos se usa el proyecto ficticio `turnix-dev-example`; sustitúyelo por el ID real del proyecto de `dev`, que **nunca** se versiona.

Para la guía práctica paso a paso, con los comandos listos para copiar, consulta [`arch/README.md`](../../arch/README.md); esta guía es la referencia completa (permisos, recuperación y resolución de problemas). El detalle del front está en [`front/README.md`](../../front/README.md) y el del back en [`back/README.md`](../../back/README.md).

## 1. Visión general

```mermaid
flowchart LR
    A[Requisitos previos<br/>herramientas y credenciales] --> B[arch/bootstrap<br/>estado local, una sola vez]
    B -->|bucket turnix-dev-tfstate| C[arch/envs/dev<br/>init / plan / apply]
    C -->|registry + servicio turnix-dev-back| K[arch/scripts/deploy-back.sh<br/>docker build + push<br/>+ gcloud run services update]
    K -->|back_url → VITE_API_BASE_URL| D
    C -->|salida site_id| D[front/scripts/deploy.sh<br/>pnpm build + firebase deploy]
    D --> E[Comprobación<br/>back, front y CORS]
    C -->|salidas de ci-identity + back_url| F[Entorno dev de GitHub<br/>5 variables]
    F --> G[deploy-front.yml<br/>push a main]
    G --> D
```

| Pieza | Ruta | Qué hace |
|---|---|---|
| Bootstrap | [`arch/bootstrap/`](../../arch/bootstrap/) | Habilita las APIs base y crea el bucket `turnix-dev-tfstate` del estado remoto. Estado **local**. |
| Módulo de hosting | [`arch/modules/hosting/`](../../arch/modules/hosting/) | Activa Firebase sobre el proyecto existente y crea el site de Firebase Hosting. |
| Módulo de identidad de CI | [`arch/modules/ci-identity/`](../../arch/modules/ci-identity/) | Identidad de despliegue sin claves para GitHub Actions (Workload Identity Federation): pool, proveedor restringido al repositorio y a `main`, y service account de despliegue. |
| Módulo de registro | [`arch/modules/registry/`](../../arch/modules/registry/) | Repositorio Docker de Artifact Registry `turnix-<env>-images`. |
| Módulo de servicio Cloud Run | [`arch/modules/run-service/`](../../arch/modules/run-service/) | Service account propia y servicio Cloud Run genérico (privado por defecto; `public = true` solo para el back). |
| Entorno `dev` | [`arch/envs/dev/`](../../arch/envs/dev/) | Instancia los módulos `hosting`, `ci-identity`, `registry` y `run-service` (servicio `turnix-dev-back`) e importa Firebase si ya está activo (`imports.tf`); estado remoto en el bucket del bootstrap con prefijo `envs/dev`. |
| API (back) | [`back/`](../../back/) | FastAPI con `GET /health` y `GET /api/v1/ping` (contrato en [`docs/contracts/`](../contracts/README.md)); [`arch/scripts/deploy-back.sh`](../../arch/scripts/deploy-back.sh) construye su imagen y la publica en `turnix-dev-back`. |
| Aplicación web | [`front/`](../../front/) | SPA React; [`front/scripts/deploy.sh`](../../front/scripts/deploy.sh) la compila (con la URL del back en `VITE_API_BASE_URL`) y la publica con la Firebase CLI usando [`front/firebase.json`](../../front/firebase.json). La página inicial llama a `GET /api/v1/ping` y muestra su estado. |
| Despliegue continuo | [`.github/workflows/`](../../.github/workflows/) | Comprobaciones del front y del back en cada PR y publicación automática del front en `dev` en cada push a `main` ([sección 11](#11-despliegue-continuo)). El back **no** tiene despliegue continuo: se publica a mano ([4.3](#43-publicar-el-back-en-cloud-run)). |

Nada de esto crea el proyecto GCP, la organización ni la facturación: el proyecto de `dev` ya debe existir con facturación activa.

### 1.1. Ejecución en tres niveles

El back se puede probar en tres niveles, de menor a mayor coste; los dos primeros no necesitan credenciales ni Google Cloud (design D7 de `back-skeleton`):

| Nivel | Back | Front | Detalle |
|---|---|---|---|
| 1. Proceso | `cd back && uv run fastapi dev src/turnix_back/main.py` (puerto 8000, recarga automática) | `cd front && pnpm dev` (puerto 5173; `VITE_API_BASE_URL` por defecto `http://localhost:8000`) | [`back/README.md`](../../back/README.md), [`front/README.md`](../../front/README.md) |
| 2. Contenedor (la misma imagen que Cloud Run) | `docker build -t turnix-back back/` y `docker run --rm -p 8000:8080 turnix-back` | Igual que en el nivel 1 | [`back/README.md`](../../back/README.md) |
| 3. `dev` en GCP | `arch/scripts/deploy-back.sh` publica en Cloud Run ([4.3](#43-publicar-el-back-en-cloud-run)) | `front/scripts/deploy.sh` con `VITE_API_BASE_URL` = `back_url` ([sección 5](#5-publicar-el-front)) | Esta guía y [`arch/README.md`](../../arch/README.md) |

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

> **Recomendado:** crea una alerta de presupuesto en la cuenta de facturación (Cloud Console → *Facturación* → *Presupuestos y alertas*) con un importe bajo. Este entorno solo usa un bucket de estado y Firebase Hosting, así que el coste esperado es mínimo, y la alerta avisa de cualquier sorpresa.

## 3. Bootstrap (una sola vez por proyecto)

[`arch/bootstrap/`](../../arch/bootstrap/) habilita las APIs `serviceusage`, `cloudresourcemanager`, `storage`, `firebase` y `firebasehosting`, más `iam`, `iamcredentials` y `sts` para el despliegue continuo y `run` y `artifactregistry` para el back (todas con `disable_on_destroy = false`), y crea el bucket `turnix-<environment>-tfstate`: región UE, versionado, acceso uniforme, `public_access_prevention = "enforced"`, `force_destroy = false` y `prevent_destroy = true`. Detalle en su [README](../../arch/bootstrap/README.md).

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
terraform -chdir=bootstrap plan -out=tfplan    # revisar: 11 recursos a crear (10 APIs + bucket)
terraform -chdir=bootstrap apply tfplan        # solo con aprobación explícita
terraform -chdir=bootstrap output -raw state_bucket_name   # → turnix-dev-tfstate
```

La salida `state_bucket_name` es el valor de `bucket` que necesita `arch/envs/dev/backend.hcl`.

**Re-aplicar al añadir APIs.** Si el bootstrap ya se aplicó antes de que existieran `iam`, `iamcredentials` y `sts` (necesarias para el [despliegue continuo](#11-despliegue-continuo)), se repiten `plan` y `apply` con el mismo estado local: es idempotente y el plan solo debe mostrar las 3 altas de `google_project_service.base[...]`, sin cambios en el bucket. Lo mismo para el back (cambio `back-skeleton`): si el bootstrap ya estaba aplicado sin `run` ni `artifactregistry`, el plan solo debe mostrar `Plan: 2 to add, 0 to change, 0 to destroy` (esas dos APIs), y debe aplicarse **antes** del `apply` de `envs/dev` que crea el repositorio de imágenes y el servicio del back. Detalle en el [README del bootstrap](../../arch/bootstrap/README.md) y en [`arch/README.md` §3](../../arch/README.md#3-bootstrap-una-sola-vez-por-proyecto).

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

Salidas: `site_id` (segundo argumento de `front/scripts/deploy.sh`), `default_url` (`https://<site_id>.web.app`), `workload_identity_provider` y `deploy_service_account_email` (estas dos y `site_id` se copian a las variables del entorno `dev` de GitHub, ver [11.3](#113-entorno-dev-de-github-y-sus-variables)), `back_url` (URL `*.run.app` del back: `VITE_API_BASE_URL` del front y variable `BACK_API_URL` de GitHub) y `back_image_repository` (ruta del repositorio de imágenes donde publica `deploy-back.sh`).

El estado se guarda en el backend `gcs` con prefijo `envs/dev` (fijado en `arch/envs/dev/backend.tf`); el bucket llega por `backend.hcl`, que no se versiona.

### 4.1. Import de Firebase ya activo (`imports.tf`)

Si el proyecto se creó desde la consola de Firebase, Firebase ya está activo y crear `google_firebase_project` fallaría con *already exists*. Por eso [`arch/envs/dev/imports.tf`](../../arch/envs/dev/imports.tf) declara un bloque `import` que **adopta** el proyecto Firebase existente en el estado en lugar de crearlo (design D7):

```hcl
import {
  to = module.hosting.google_firebase_project.this
  id = "projects/${var.project_id}"
}
```

- El primer `plan` debe mostrar `Plan: 1 to import, 11 to add, 0 to change, 0 to destroy`: se importa Firebase y se crean el site `turnix-dev-web` (o el `site_id` configurado), los 6 recursos de `module.ci_identity` (pool, proveedor, service account, binding `workloadIdentityUser` y 2 roles de proyecto) y los 4 del back (repositorio `turnix-dev-images`, service account `turnix-dev-back`, servicio `turnix-dev-back` y binding `allUsers` con `roles/run.invoker`). Si el site y la identidad ya estaban aplicados (antes del cambio `back-skeleton`), solo aparecen las 4 altas del back. Si el plan muestra cualquier destrucción o reemplazo, no se aplica.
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
terraform -chdir=envs/dev plan -out=tfplan     # esperado: Plan: 1 to import, 11 to add, 0 to change, 0 to destroy
terraform -chdir=envs/dev apply tfplan         # solo con aprobación explícita (lo ejecuta el humano)
terraform -chdir=envs/dev output site_id
terraform -chdir=envs/dev output default_url
terraform -chdir=envs/dev output back_url
```

Con `-chdir`, la ruta de `-backend-config=backend.hcl` se resuelve dentro de `envs/dev/`. `-reconfigure` evita que Terraform intente migrar el estado si antes se hizo `init -backend=false` (verificación local, [sección 7](#7-verificación-local-de-calidad-sin-credenciales)) u otro `init` con otra configuración de backend; tras la verificación local hay que repetir este `init` antes del siguiente plan real.

Tras el primer `apply`, `turnix-dev-back` sirve la imagen pública `us-docker.pkg.dev/cloudrun/container/hello`, porque aún no hay ninguna imagen en `turnix-dev-images`; responde `200` en cualquier ruta (también en `/health`) hasta la primera publicación del back ([4.3](#43-publicar-el-back-en-cloud-run)). Terraform ignora después los cambios de imagen que hace `gcloud` (`lifecycle.ignore_changes`), así que un `plan` posterior no vuelve a `hello`. La service account `turnix-dev-back` no tiene roles en este cambio.

### 4.3. Publicar el back en Cloud Run

[`arch/scripts/deploy-back.sh`](../../arch/scripts/deploy-back.sh) `<project_id> <region> [version]` construye la imagen de `back/` con Docker local (`--platform linux/amd64`, `APP_VERSION=<version>`), la etiqueta como `<region>-docker.pkg.dev/<project_id>/turnix-dev-images/back:<version>`, la sube con `docker push` y la despliega con `gcloud run services update turnix-dev-back --image ...`. La versión por defecto es el commit corto (`git rev-parse --short HEAD`). Si faltan argumentos, `docker` o `gcloud`, o falla un paso, termina con error sin ejecutar los siguientes. Qué hace cada paso y por qué, en [`arch/README.md` §4.1](../../arch/README.md#41-publicar-el-back-en-cloud-run).

Requiere el bootstrap re-aplicado ([sección 3](#3-bootstrap-una-sola-vez-por-proyecto)) y el `apply` de `envs/dev`. Desde la carpeta `arch/` y solo con aprobación explícita:

```bash
cd arch
PROJECT_ID=turnix-dev-example
gcloud auth configure-docker europe-southwest1-docker.pkg.dev        # una vez por máquina
bash scripts/deploy-back.sh "$PROJECT_ID" europe-southwest1          # versión = commit corto de HEAD
bash scripts/deploy-back.sh "$PROJECT_ID" europe-southwest1 3f2c1ab  # versión explícita
```

`GET /api/v1/ping` devuelve como `version` la versión publicada; las comprobaciones están en la [sección 6](#6-comprobación) y la vuelta atrás en la [sección 8](#8-vuelta-atrás).

## 5. Publicar el front

[`front/scripts/deploy.sh`](../../front/scripts/deploy.sh) recibe `<project_id> <site_id> [app_env]` y:

1. Valida los argumentos, exige `VITE_API_BASE_URL` (URL pública del back) en el entorno y comprueba que `firebase` y `pnpm` están instalados.
2. Ejecuta `pnpm build` con `VITE_APP_ENV=<app_env>` (por defecto `dev`) y `VITE_API_BASE_URL`. Ambas son configuración **pública** que se incrusta en el bundle (la página muestra el entorno y el estado del API); nunca se ponen secretos en variables `VITE_*`. Si el build falla, no publica nada.
3. Asocia el *target* `web` de [`front/firebase.json`](../../front/firebase.json) al site: `firebase target:apply hosting web <site_id> --project <project_id>`. Esto genera `front/.firebaserc`, que está ignorado por git y no se versiona.
4. Publica `front/dist` con `firebase deploy --only hosting:web --project <project_id> --non-interactive`.

`front/firebase.json` reescribe cualquier ruta a `/index.html` (SPA) y fija las cabeceras de caché (`index.html` sin caché, `/assets/**` inmutables). El contenido se publica **fuera del estado de Terraform**: Terraform crea el site y el front publica su build, así que una versión nueva de la app no toca el estado (design D3). Detalle en [`front/README.md`](../../front/README.md).

Desde la carpeta `arch/`, igual que en [`arch/README.md`](../../arch/README.md) (solo con aprobación explícita):

```bash
cd arch
PROJECT_ID=turnix-dev-example
SITE_ID="$(terraform -chdir=envs/dev output -raw site_id)"   # normalmente turnix-dev-web
VITE_API_BASE_URL="$(terraform -chdir=envs/dev output -raw back_url)"   # URL *.run.app del back
export VITE_API_BASE_URL
(cd ../front && bash scripts/deploy.sh "$PROJECT_ID" "$SITE_ID")
```

El subshell `( cd ../front && ... )` ejecuta el script desde `front/` y vuelve a `arch/` al terminar. Conviene publicar antes el back ([4.3](#43-publicar-el-back-en-cloud-run)): con la imagen `hello` la página no podrá mostrar `pong`.

Errores del script, sin llegar a publicar nada:

| Situación | Código de salida | Mensaje |
|---|---|---|
| Faltan `project_id` o `site_id`, o sobran argumentos | `2` | `Uso: deploy.sh <project_id> <site_id> [app_env]` |
| Falta `VITE_API_BASE_URL` en el entorno | `2` | `Error: falta VITE_API_BASE_URL (URL pública del API del back). Ejemplo: ...` |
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

La primera debe mostrar un `<title>` con `Turnix`; la segunda, `200`. Si el rewrite de `front/firebase.json` no estuviera aplicado, la ruta profunda daría `404` al recargar. Comprueba la URL del site de Turnix (`turnix-dev-web` o el `site_id` configurado), no la del site por defecto `<project_id>.web.app`. En el navegador, la página muestra `Turnix`, el entorno `dev` y «API: pong (versión …)», y la consola de las herramientas de desarrollo **no** muestra errores de CORS. Si aparece «No se pudo conectar con el API», revisa que el back esté publicado, que `VITE_API_BASE_URL` del build sea `back_url` y que `CORS_ALLOWED_ORIGINS` del servicio incluya el site. Tras el primer despliegue la URL puede tardar unos minutos en servir el contenido.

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
bash scripts/tests/deploy_back_test.sh   # deploy-back.sh con docker, gcloud y git falsos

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
   cd arch
   gcloud run revisions list --service turnix-dev-back --region europe-southwest1 --project turnix-dev-example
   gcloud run services update-traffic turnix-dev-back --to-revisions <revision_anterior>=100 \
     --region europe-southwest1 --project turnix-dev-example
   # o bien
   bash scripts/deploy-back.sh turnix-dev-example europe-southwest1 <version_anterior>
   ```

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
  for api in serviceusage cloudresourcemanager storage firebase firebasehosting iam iamcredentials sts run artifactregistry; do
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

Desde el cambio `front-deploy-pipeline` (issue #5), las Pull Requests ejecutan las comprobaciones del front y cada push a `main` publica el front en el site de `dev` sin intervención manual ni credenciales personales. Desde `back-skeleton` (issue #6), las PR ejecutan también las comprobaciones del back y el despliegue del front exige la URL del back (`BACK_API_URL`). El back no tiene despliegue continuo: se publica a mano ([4.3](#43-publicar-el-back-en-cloud-run)). Decisión y alternativas en el [ADR 0001](../adr/0001-ci-cd-github-actions-wif.md); visión general y diagrama en [`docs/architecture.md` §7](../architecture.md#7-despliegue-continuo). La publicación manual de la [sección 5](#5-publicar-el-front) sigue disponible.

### 11.1. Workflows

| Workflow | Se dispara con | Qué hace |
|---|---|---|
| [`front-checks.yml`](../../.github/workflows/front-checks.yml) | `workflow_call` (lo llaman los otros dos) | Única definición de las comprobaciones del front, en `front/`: Node 22, `corepack enable pnpm`, `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm exec playwright install --with-deps chromium` y `pnpm test:e2e` (incluye accesibilidad). Job `front`. |
| [`back-checks.yml`](../../.github/workflows/back-checks.yml) | `workflow_call` (lo llama `ci.yml`) | Única definición de las comprobaciones del back, en `back/`: `astral-sh/setup-uv` (fijado por SHA), `uv sync --frozen`, `ruff check`, `ruff format --check`, `mypy src`, `pytest` y `python -m turnix_back.openapi_export --check` (contrato [`docs/contracts/openapi.yaml`](../contracts/README.md) al día). Job `back`. Solo `contents: read`; nunca despliega. |
| [`ci.yml`](../../.github/workflows/ci.yml) | `pull_request` contra `develop` y `main` | Job `front` (llama a `front-checks.yml`), job `back` (llama a `back-checks.yml`) y job `workflows`, que valida los propios workflows: `actionlint` (release 1.7.12 fijada y comprobada por SHA-256), el test estructural [`.github/tests/test_workflows.py`](../../.github/tests/test_workflows.py), el test de [`verify-site.sh`](../../.github/tests/verify_site_test.sh) y `shellcheck`. Solo `contents: read`: no obtiene credenciales de Google Cloud ni despliega. Un push nuevo a la PR cancela la ejecución anterior. |
| [`deploy-front.yml`](../../.github/workflows/deploy-front.yml) | `push` a `main` (merge de `release/*` o `hotfix/*`) y `workflow_dispatch` | Job `checks` (llama a `front-checks.yml`) y, solo si pasa, job `deploy` en el entorno `dev` de GitHub: comprueba las cinco variables del entorno (incluida `BACK_API_URL`), instala dependencias, se autentica con `google-github-actions/auth` por Workload Identity Federation (credenciales de corta duración), instala `firebase-tools` 16.0.1, publica con `front/scripts/deploy.sh "$GCP_PROJECT_ID" "$FIREBASE_SITE_ID" dev` (con `VITE_API_BASE_URL` = `vars.BACK_API_URL`) y verifica el site con [`.github/scripts/verify-site.sh`](../../.github/scripts/verify-site.sh). |

- `deploy` es el único job con `id-token: write`. Todas las acciones de terceros están fijadas por SHA de commit.
- `concurrency: deploy-front-dev` sin cancelación: un despliegue en curso nunca se cancela; el siguiente espera a que termine.
- `verify-site.sh <url_base>` pide la raíz y `/cualquier/ruta` y exige HTTP 200 y `Turnix` en el `<title>`, con hasta 6 intentos separados 10 s para absorber la propagación de la CDN (ajustables con `VERIFY_SITE_ATTEMPTS` y `VERIFY_SITE_DELAY`).
- La identidad de despliegue ([`arch/modules/ci-identity/`](../../arch/modules/ci-identity/README.md)) solo acepta tokens del repositorio con el id numérico configurado **y** de `refs/heads/main`; la service account `turnix-dev-front-deploy` solo tiene `roles/firebasehosting.admin` y `roles/serviceusage.serviceUsageConsumer`. No existe ninguna clave de service account.

### 11.2. Requisitos (los aplica el humano)

Con aprobación explícita y tras revisar cada plan:

1. **Re-aplicar el bootstrap** para habilitar `iam`, `iamcredentials` y `sts` ([sección 3](#3-bootstrap-una-sola-vez-por-proyecto), *Re-aplicar al añadir APIs*). Plan esperado: 3 altas de `google_project_service.base[...]`, sin cambios en el bucket.
2. **Aplicar `arch/envs/dev`** con `github_repository_id` en `terraform.tfvars` ([sección 4](#4-entorno-dev-init-plan-y-apply)). El id numérico del repositorio se obtiene con:

   ```bash
   gh api repos/<owner>/<repo> --jq .id     # p. ej. 123456789 (valor ficticio)
   ```

   Plan esperado si el site ya existe: `6 to add, 0 to change, 0 to destroy` (pool `turnix-dev-github`, proveedor `github`, service account `turnix-dev-front-deploy`, binding `workloadIdentityUser` y 2 roles de proyecto).
3. **Back (`back-skeleton`):** re-aplicar el bootstrap para `run` y `artifactregistry` (`2 to add`), aplicar `envs/dev` (las 4 altas del back, [4.2](#42-pasos)), publicar el back ([4.3](#43-publicar-el-back-en-cloud-run)) y crear la variable `BACK_API_URL` ([11.3](#113-entorno-dev-de-github-y-sus-variables)) **antes del siguiente merge en `main`**.

### 11.3. Entorno `dev` de GitHub y sus variables

El job `deploy` lee los identificadores de variables del **entorno** `dev` de GitHub (`vars.*`). No son secretos, pero no se versionan en el código.

1. Crear el entorno `dev`: en GitHub, *Settings* → *Environments* → *New environment* → `dev`, o con la CLI:

   ```bash
   gh api -X PUT "repos/{owner}/{repo}/environments/dev"
   ```

   Recomendado: en *Deployment branches and tags*, limitar el entorno a la rama `main` (*Selected branches and tags*). Es una segunda barrera además de la condición de la federación.

2. Copiar las salidas de Terraform a las cinco variables, desde la carpeta `arch/` y con la sesión de `gh` en el repositorio:

   | Variable (entorno `dev`) | Origen |
   |---|---|
   | `GCP_PROJECT_ID` | `project_id` de `envs/dev/terraform.tfvars` |
   | `FIREBASE_SITE_ID` | `terraform output -raw site_id` |
   | `GCP_WORKLOAD_IDENTITY_PROVIDER` | `terraform output -raw workload_identity_provider` |
   | `GCP_DEPLOY_SERVICE_ACCOUNT` | `terraform output -raw deploy_service_account_email` |
   | `BACK_API_URL` | `terraform output -raw back_url` (crearla tras la primera publicación del back, [4.3](#43-publicar-el-back-en-cloud-run)) |

   ```bash
   cd arch
   gh variable set GCP_PROJECT_ID --env dev --body "turnix-dev-example"
   gh variable set FIREBASE_SITE_ID --env dev --body "$(terraform -chdir=envs/dev output -raw site_id)"
   gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --env dev --body "$(terraform -chdir=envs/dev output -raw workload_identity_provider)"
   gh variable set GCP_DEPLOY_SERVICE_ACCOUNT --env dev --body "$(terraform -chdir=envs/dev output -raw deploy_service_account_email)"
   gh variable set BACK_API_URL --env dev --body "$(terraform -chdir=envs/dev output -raw back_url)"
   gh variable list --env dev     # deben aparecer las cinco
   ```

   Formato esperado (valores ficticios): `GCP_WORKLOAD_IDENTITY_PROVIDER` = `projects/<número-de-proyecto>/locations/global/workloadIdentityPools/turnix-dev-github/providers/github`, `GCP_DEPLOY_SERVICE_ACCOUNT` = `turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com` y `BACK_API_URL` = `https://turnix-dev-back-abc123-no.a.run.app`.

   > **Orden:** `BACK_API_URL` se crea después de publicar el back por primera vez y **antes del siguiente merge en `main`**. Si falta, el job `deploy` falla en *Comprobar variables del entorno dev*, antes de autenticarse en Google Cloud, con `::error::Falta la variable 'BACK_API_URL' en el entorno 'dev' de GitHub` ([11.6](#116-diagnóstico)). Si cambia la URL del back, se actualiza la variable y se vuelve a publicar el front.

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

> **Confírmalos en la primera PR** que ejecute `ci.yml` (pestaña *Checks* de la PR, o `gh pr checks <nº>`) antes de marcarlos como requeridos: GitHub solo ofrece en el buscador de checks los que ya se han ejecutado alguna vez, y la interfaz puede mostrarlos con el prefijo del workflow (`ci / ...`) sin que ese prefijo forme parte del nombre que hay que exigir.

### 11.5. Primer despliegue

`deploy-front.yml` solo existe en `main` cuando llega allí con la primera `release/*` (o `hotfix/*`) que lo incluya. A partir de ese momento:

- **Automático:** el propio merge de esa `release/*` en `main` dispara el workflow.
- **Manual:** relanzarlo sobre `main` (solo funciona con `--ref main`; desde otra rama la federación rechaza el token):

  ```bash
  gh workflow run deploy-front.yml --ref main
  gh run list --workflow deploy-front.yml --limit 5
  gh run watch      # elegir la ejecución en curso
  ```

Comprueba que `checks` y `deploy` terminan en verde, que el paso *Verificar el site publicado* muestra `==> Site verificado: https://<site_id>.web.app` y, si quieres, repite la [comprobación](#6-comprobación) a mano. El entorno `dev` de GitHub muestra el enlace al site del último despliegue. Si algo falla, ver [11.6](#116-diagnóstico).

### 11.6. Diagnóstico

| Síntoma (log del job) | Causa probable | Qué hacer |
|---|---|---|
| Falla `checks` (lint, tests, build o e2e) | El código de `main` no pasa las comprobaciones. | No se despliega nada; el site conserva la versión anterior. Reproducir en local (`pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e` en `front/`) y corregir con una `hotfix/*`. |
| `::error::Falta la variable '<NOMBRE>' en el entorno 'dev' de GitHub` en *Comprobar variables del entorno dev* | Variable no creada, vacía o creada en otro entorno (típico con `BACK_API_URL` si se mergea en `main` antes de publicar el back). | Crearla como en [11.3](#113-entorno-dev-de-github-y-sus-variables) y comprobar con `gh variable list --env dev`. |
| `Branch "<rama>" is not allowed to deploy to dev due to environment protection rules` | Ejecución desde una rama distinta de `main` con el entorno limitado a `main`. | Lanzar con `--ref main`. Es el comportamiento esperado. |
| *Autenticación en Google Cloud* falla con `unauthorized_client` / `The given credential is rejected by the attribute condition` | El token no cumple la condición del proveedor: viene de otra rama (`workflow_dispatch` con `--ref` distinto de `main`), de un fork u otro repositorio, o `github_repository_id` de `terraform.tfvars` no es el id real del repositorio. | Lanzar desde `main`. Si ocurre desde `main`, comprobar `gh api repos/<owner>/<repo> --jq .id` contra `github_repository_id` y, si difiere, corregirlo y volver a aplicar `envs/dev` (con aprobación). |
| *Autenticación* o el primer comando de Google falla con `Permission 'iam.serviceAccounts.getAccessToken' denied` o `PERMISSION_DENIED` sobre `iamcredentials`/`sts` | Falta el binding `roles/iam.workloadIdentityUser`, las APIs `iamcredentials`/`sts` no están habilitadas (bootstrap sin re-aplicar) o `GCP_WORKLOAD_IDENTITY_PROVIDER`/`GCP_DEPLOY_SERVICE_ACCOUNT` están mal copiadas. Tras un `apply` reciente, IAM puede tardar unos minutos en propagarse. | Revisar [11.2](#112-requisitos-los-aplica-el-humano) y [11.3](#113-entorno-dev-de-github-y-sus-variables); esperar unos minutos y relanzar. |
| *Publicar en Firebase Hosting* falla con `403` / `HTTP Error: 403, The caller does not have permission` o pide un permiso concreto (p. ej. `firebase.projects.get`) | La Firebase CLI con credenciales federadas necesita un permiso no previsto en los dos roles de la service account. | **No** conceder roles a mano (y nunca `Owner`/`Editor`): añadir el rol predefinido mínimo que contenga ese permiso en [`arch/modules/ci-identity/`](../../arch/modules/ci-identity/) mediante un cambio de OpenSpec, aplicar con aprobación y documentarlo (riesgo previsto en el [ADR 0001](../adr/0001-ci-cd-github-actions-wif.md)). |
| *Verificar el site publicado*: `Intento n/6: <url> -> HTTP 404` y al final `Error: la verificación de <url> ha fallado (...)` | La CDN aún no sirve la versión nueva, `FIREBASE_SITE_ID` apunta a otro site, falta el rewrite SPA de `front/firebase.json` (falla la ruta profunda) o el `<title>` ya no contiene `Turnix`. | Ojo: **la versión nueva ya está publicada**. Comprobar a mano con los comandos de la [sección 6](#6-comprobación); si es propagación, basta con esperar; si el site está roto, [volver atrás](#117-vuelta-atrás). |
| El despliegue queda en *Queued* / *Pending* | Hay otro despliegue en curso (`concurrency` sin cancelación) o el entorno `dev` exige aprobación. | Esperar a que termine el anterior o aprobar el despliegue en la ejecución. |

### 11.7. Vuelta atrás

Siempre con aprobación explícita del humano. De menor a mayor impacto:

1. **Parar los despliegues automáticos** (los checks de PR siguen funcionando):

   ```bash
   gh workflow disable deploy-front.yml
   gh workflow enable deploy-front.yml   # para reactivarlos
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

3. **Revocar el acceso del pipeline a Google Cloud** quitando el binding `roles/iam.workloadIdentityUser` de la service account de despliegue. Lo correcto es hacerlo en Terraform ([`arch/modules/ci-identity/`](../../arch/modules/ci-identity/)) con un cambio revisado; en una urgencia puede quitarse a mano y después consolidarse en el código, porque el siguiente `apply` de `envs/dev` lo volvería a crear:

   ```bash
   gcloud iam service-accounts remove-iam-policy-binding \
     turnix-dev-front-deploy@turnix-dev-example.iam.gserviceaccount.com \
     --project turnix-dev-example \
     --role roles/iam.workloadIdentityUser \
     --member "principalSet://iam.googleapis.com/projects/<número-de-proyecto>/locations/global/workloadIdentityPools/turnix-dev-github/attribute.repository_id/123456789"
   ```

> **Aviso: *soft delete* del pool.** Un pool (o proveedor) de Workload Identity borrado queda **30 días en *soft delete*** y su id no se puede reutilizar: volver a crear `turnix-dev-github` fallaría con *already exists*. Para cortar el acceso, quita el binding (punto 3) en lugar de destruir `module.ci_identity`. Si se llegara a borrar, se recupera con `gcloud iam workload-identity-pools undelete` y se importa, siempre con aprobación. Detalle en el [README del módulo](../../arch/modules/ci-identity/README.md#aviso-soft-delete-del-pool).

### 11.8. Verificación local de los workflows (sin credenciales)

Antes de abrir una PR que toque `.github/`, desde la raíz del repositorio (con `actionlint` 1.7.12, `shellcheck` y PyYAML instalados):

```bash
actionlint
python3 -m unittest discover -s .github/tests -p 'test_*.py'
bash .github/tests/verify_site_test.sh
shellcheck .github/scripts/*.sh .github/tests/*.sh
```

Son los mismos pasos que ejecuta el job `workflows` de `ci.yml`.

## 12. Referencias

- Cambio de OpenSpec: [`openspec/changes/archive/2026-12-29-gcp-static-deploy/`](../../openspec/changes/archive/2026-12-29-gcp-static-deploy/) (`proposal.md`, `design.md`, `tasks.md`).
- Cambio de OpenSpec del despliegue continuo: [`openspec/changes/archive/2026-12-29-front-deploy-pipeline/`](../../openspec/changes/archive/2026-12-29-front-deploy-pipeline/) (`proposal.md`, `design.md`, `tasks.md`).
- Cambio de OpenSpec del esqueleto del back: [`openspec/changes/archive/2026-12-29-back-skeleton/`](../../openspec/changes/archive/2026-12-29-back-skeleton/) (`proposal.md`, `design.md`, `tasks.md`).
- Contratos entre componentes: [`docs/contracts/README.md`](../contracts/README.md).
- Decisión de CI/CD: [ADR 0001](../adr/0001-ci-cd-github-actions-wif.md).
- Reglas de infraestructura: [`arch/AGENTS.md`](../../arch/AGENTS.md).
- Arquitectura de despliegue: [`docs/architecture.md`](../architecture.md).
