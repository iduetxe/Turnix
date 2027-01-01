# arch — Guía práctica para desplegar `dev`

Esta guía explica paso a paso cómo repetir el despliegue de `dev` en Google Cloud: **qué hace** cada paso y **por qué** se hace así. La referencia completa, con más detalle de permisos y de recuperación, está en [`docs/guides/deploy-dev.md`](../docs/guides/deploy-dev.md).

Todos los comandos se ejecutan **desde `arch/`**. Para que se puedan copiar tal cual, el ID del proyecto va en una variable de shell. Sustituye el valor de ejemplo por el ID real de tu proyecto, pero **no lo escribas nunca en ficheros versionados**:

```bash
cd arch
PROJECT_ID=turnix-dev-example
```

> Ningún paso de `apply` se ejecuta sin la aprobación explícita del humano (ver [`AGENTS.md`](AGENTS.md)). Antes de aplicar, lee siempre el plan.

## 0. Qué se despliega

El despliegue tiene cuatro piezas, que se ejecutan en este orden. El back se publica con un script (paso 4.1): a mano o desde su pipeline de GitHub Actions en cada push a `main` (paso 6). La publicación del front puede hacerse a mano (paso 5) o la hace su propio pipeline en cada push a `main` (paso 6); los dos pipelines son independientes y se ejecutan en paralelo:

```mermaid
flowchart LR
  B["bootstrap/<br/>APIs + bucket de estado<br/>(estado local)"] --> D["envs/dev/<br/>Firebase + site de Hosting<br/>+ identidad de despliegue (WIF)<br/>+ Artifact Registry + Cloud Run del back<br/>(estado en el bucket)"]
  D --> K["../back/scripts/deploy-back.sh<br/>docker build + push<br/>→ gcloud run services update"]
  K -. "back_url → VITE_API_BASE_URL" .-> F
  D --> F["../front/<br/>build de la app React<br/>(scripts/deploy.sh → firebase deploy)"]
  D -. "salidas → variables del entorno dev de GitHub" .-> G["../.github/<br/>deploy-front.yml<br/>(push a main)"]
  G --> F
  D -. "salidas → variables del entorno dev de GitHub" .-> H["../.github/<br/>deploy-back.yml<br/>(push a main)"]
  H --> K
```

| Paso | Carpeta | Qué crea | Con qué |
|---|---|---|---|
| 1 | [`bootstrap/`](bootstrap/) | Habilita las APIs base (incluidas `iam`, `iamcredentials` y `sts` para la federación de identidad, e `identitytoolkit`, `sqladmin`, `servicenetworking` y `compute` para Firebase Auth, Cloud SQL y la red privada) y crea el bucket `turnix-dev-tfstate`, donde se guarda el estado de Terraform de `dev`. | Terraform, estado local |
| 2 | [`envs/dev/`](envs/dev/) | Activa Firebase en el proyecto (o lo importa si ya estaba activo) y crea el site de Hosting `turnix-dev-web` (módulo [`modules/hosting/`](modules/hosting/)), la identidad de despliegue sin claves para GitHub Actions: pool `turnix-dev-github`, proveedor `github` restringido a este repositorio y a `main`, y service accounts `turnix-dev-front-deploy` y `turnix-dev-back-deploy` (módulo [`modules/ci-identity/`](modules/ci-identity/)), el repositorio de imágenes `turnix-dev-images` (módulo [`modules/registry/`](modules/registry/)) y el servicio Cloud Run `turnix-dev-back` con su service account (módulo [`modules/run-service/`](modules/run-service/)), más los tres roles de recurso de `turnix-dev-back-deploy` sobre ese repositorio, ese servicio y su service account. Además (cambio `auth-database-infra`, [ADR 0003](../docs/adr/0003-acceso-privado-base-de-datos.md)): Firebase Auth / Identity Platform sin registro público ([`modules/identity/`](modules/identity/)), la red privada `turnix-dev-vpc` ([`modules/network/`](modules/network/)), Cloud SQL `turnix-dev-db` solo con IP privada y autenticación IAM ([`modules/database/`](modules/database/)), el job de administración `turnix-dev-back-admin` ([`modules/run-job/`](modules/run-job/)) y los roles de proyecto de la SA del back. | Terraform, estado remoto en el bucket |
| 2.1 | [`back/scripts/deploy-back.sh`](../back/scripts/deploy-back.sh) | Construye la imagen del back ([`../back/`](../back/)) con Docker local, la sube a `turnix-dev-images` y la despliega en `turnix-dev-back`: a mano o desde el pipeline ([`../.github/workflows/deploy-back.yml`](../.github/workflows/deploy-back.yml)). | Docker + gcloud |
| 3 | [`../front/`](../front/) | Compila la aplicación web (React) y publica el resultado en ese site con [`front/scripts/deploy.sh`](../front/scripts/deploy.sh): a mano o desde el pipeline ([`../.github/workflows/deploy-front.yml`](../.github/workflows/deploy-front.yml)). | Node + pnpm + Firebase CLI |

**Qué NO hace:** no crea el proyecto GCP, ni la organización, ni la cuenta de facturación. El proyecto ya debe existir y tú aportas su ID. Tampoco despliega el `solver`. Ni el `front` ni las versiones del back los publica Terraform: lo hacen sus scripts, fuera del estado (pasos 4.1 y 5).

## 1. Requisitos

### 1.1. Herramientas

| Herramienta | Para qué | Comprobar |
|---|---|---|
| Terraform ≥ 1.9 | Crear la infraestructura | `terraform version` |
| gcloud | Credenciales, facturación y comprobaciones | `gcloud version` |
| Docker | Construir y subir la imagen del back (paso 4.1) | `docker version` |
| Firebase CLI (`firebase-tools`) | Publicar el front | `firebase --version` |
| Node 22 | Compilar el front | `node --version` |
| pnpm (vía Corepack) | Instalar dependencias y compilar el front | `corepack enable pnpm && pnpm --version` |
| tflint, checkov, shellcheck | Verificación local de calidad (paso 8) | `tflint --version`, `checkov --version`, `shellcheck --version` |
| actionlint, Python 3 + PyYAML | Verificación local de los workflows de CI/CD (paso 8) | `actionlint -version`, `python3 -c 'import yaml'` |
| GitHub CLI (`gh`) | Variables del entorno `dev` de GitHub (paso 6) | `gh --version` |

### 1.2. Permisos

En un proyecto de `dev` personal lo más sencillo es ser **Owner**. Si no, necesitas los roles granulares que se detallan en [`docs/guides/deploy-dev.md` §2.3](../docs/guides/deploy-dev.md#23-permisos-en-el-proyecto-de-dev): habilitar APIs, administrar Storage y administrar Firebase; para el back, además, administrar Artifact Registry, Cloud Run y service accounts.

### 1.3. Facturación activa (plan Blaze)

**Por qué:** para crear el bucket GCS del estado, el proyecto debe tener una cuenta de facturación vinculada. Un proyecto creado desde la consola de Firebase suele quedarse en el plan gratuito **Spark**, sin facturación. En ese caso el bootstrap habilita las APIs, pero falla al crear el bucket.

**Cómo comprobarlo** (`True` significa que la facturación está activa):

```bash
gcloud billing projects describe "$PROJECT_ID" --format='value(billingEnabled)'
```

**Cómo vincular una cuenta de facturación:**

```bash
gcloud billing accounts list                     # anota el ACCOUNT_ID (formato XXXXXX-XXXXXX-XXXXXX)
gcloud billing projects link "$PROJECT_ID" --billing-account=XXXXXX-XXXXXX-XXXXXX
```

**Problemas que ya hemos visto:**

| Síntoma | Causa | Solución |
|---|---|---|
| `403 ... The billing account for the owning project is disabled` al crear el bucket | El proyecto no tiene facturación activa. | Vincula una cuenta de facturación (arriba) y repite el `plan` del bootstrap (paso 3, "Si el apply queda a medias"). |
| `Cloud billing quota exceeded` al vincular | La cuenta de facturación tiene un límite de **proyectos vinculados** y está lleno. | (a) Desvincula un proyecto que ya no uses: `gcloud billing projects unlink OTRO_PROJECT_ID`. Libera el hueco al momento. Borrar un proyecto **no** lo libera, porque queda 30 días pendiente de eliminación. (b) Pide más cuota a Google. (c) Usa o crea otra cuenta de facturación. |

> **Aviso:** desvincular la facturación de un proyecto **detiene sus servicios de pago**. Hazlo solo con proyectos que de verdad estén en desuso.

**Recomendación:** crea una **alerta de presupuesto** en la cuenta de facturación (Consola → Facturación → Presupuestos y alertas). Este despliegue tiene un coste prácticamente nulo, pero la alerta te avisa si algo se dispara.

## 2. Credenciales con el proyecto explícito

**Por qué:** el proyecto por defecto de `gcloud`, y el que recuerde la Firebase CLI, puede ser otro distinto de `dev`. Además, `google_firebase_project` exige un *quota project* cuando Terraform usa tus credenciales de usuario. Por eso los providers de `envs/dev` llevan `user_project_override = true` y `billing_project = project_id`, y las credenciales ADC deben tener fijado ese proyecto.

```bash
gcloud config set project "$PROJECT_ID"          # proyecto por defecto de gcloud
gcloud config get-value project                  # comprobar que es el de dev
gcloud auth application-default login            # credenciales (ADC) que usa Terraform
gcloud auth application-default set-quota-project "$PROJECT_ID"
firebase login                                   # la Firebase CLI tiene su propia sesión
```

En el resto de la guía el proyecto se pasa siempre de forma explícita: `project_id` en `terraform.tfvars` o en `TF_VAR_project_id` (paso 2.1) para Terraform y `--project` para `firebase` (lo hace `front/scripts/deploy.sh`).

### 2.1. Inicialización local (una vez por máquina)

**Por qué:** `terraform.tfvars`, `backend.hcl` y el estado local del bootstrap (`bootstrap/terraform.tfstate`) no se versionan, así que viven en la carpeta del clon. Si trabajas con varios worktrees, o borras uno, se pierden o quedan desperdigados. El caso grave es el estado del bootstrap: si un `apply` se ejecuta sin él, Terraform intenta crear de nuevo el bucket y falla con `409` porque ya existe. Se recupera importándolo (ver [`docs/guides/deploy-dev.md` §9](../docs/guides/deploy-dev.md#9-si-se-pierde-el-estado-local-del-bootstrap)), pero es mejor no perderlo. Esta configuración deja todo en tu `$HOME`, igual para cualquier worktree. Es **opcional**: copiar los `.example` en cada worktree (pasos 3 y 4) sigue funcionando.

**1) Variables de Terraform en el entorno.** Añade a `~/.bashrc` (con tus valores reales, que **nunca** van a ficheros versionados):

```bash
export TF_VAR_project_id="turnix-dev-example"       # ID real del proyecto de dev
export TF_VAR_environment="dev"                     # lo pide arch/bootstrap
export TF_VAR_github_repository_id="123456789"      # lo pide arch/envs/dev (gh api repos/<owner>/<repo> --jq .id)
```

```bash
source ~/.bashrc
```

- Terraform lee cualquier `TF_VAR_<nombre>` como valor de la variable `<nombre>`, desde cualquier worktree y raíz.
- Las variables que una raíz no declara se ignoran sin error: `environment` solo la usa el bootstrap y `github_repository_id` solo `envs/dev`.
- **Precedencia:** si existe un `terraform.tfvars` en la raíz, sus valores **ganan** a los `TF_VAR_*` (y `-var` gana a ambos). Si usas `TF_VAR_*`, no dejes un `terraform.tfvars` antiguo con otros valores.
- Cuando exista `prod`, unas variables globales en `~/.bashrc` dejan de servir (apuntarían siempre a `dev`): conviene pasar a variables por directorio, p. ej. con [direnv](https://direnv.net/) y un `.envrc` no versionado en cada entorno.

**2) Configuración fija del backend de `dev`.** Un único `backend.hcl` fuera del repositorio:

```bash
mkdir -p ~/.config/turnix
printf 'bucket = "turnix-dev-tfstate"\n' > ~/.config/turnix/backend-dev.hcl
```

Y en cada worktree, una vez (el directorio `.terraform/` con la configuración del backend es local a cada worktree):

```bash
terraform -chdir=envs/dev init -backend-config="$HOME/.config/turnix/backend-dev.hcl"
```

**3) Estado del bootstrap en un sitio fijo.** El estado se guarda en `~/.config/turnix/bootstrap-dev.tfstate` y cada worktree lo enlaza:

```bash
# Solo la primera vez: mover el estado existente a su sitio fijo.
# Si se había perdido, recupéralo antes importando el bucket (docs/guides/deploy-dev.md §9):
#   terraform -chdir=bootstrap import google_storage_bucket.tfstate "$TF_VAR_project_id/turnix-dev-tfstate"
mv bootstrap/terraform.tfstate ~/.config/turnix/bootstrap-dev.tfstate

# En cada worktree (desde arch/): enlazar el estado fijo
ln -s ~/.config/turnix/bootstrap-dev.tfstate bootstrap/terraform.tfstate
git check-ignore bootstrap/terraform.tfstate     # debe imprimir la ruta: el enlace queda ignorado por git
```

Terraform lee y escribe el estado a través del enlace (el fichero `terraform.tfstate.backup` sí se queda en el worktree). Si creas worktrees con un script de arranque, puedes añadir ahí el `ln -s` y el `init` del punto 2.

> **Aviso:** `~/.config/turnix/bootstrap-dev.tfstate` es la **única copia** del estado del bootstrap (no está en ningún bucket). Haz copia de seguridad (p. ej. `cp ~/.config/turnix/bootstrap-dev.tfstate ~/.config/turnix/bootstrap-dev.tfstate.$(date +%F)` tras cada apply) y no lo borres.

## 3. Bootstrap (una sola vez por proyecto)

**Qué hace:** habilita las APIs `serviceusage`, `cloudresourcemanager`, `storage`, `firebase`, `firebasehosting`, `iam`, `iamcredentials` y `sts` (estas tres, para la federación de identidad del pipeline), `run` y `artifactregistry` (back en Cloud Run y su repositorio de imágenes), `identitytoolkit`, `sqladmin`, `servicenetworking` y `compute` (Firebase Auth, Cloud SQL y red privada), y crea el bucket `turnix-dev-tfstate` con versionado, acceso uniforme, acceso público bloqueado y protección contra borrado. Detalle en [`bootstrap/README.md`](bootstrap/README.md).

**Por qué va aparte:** este paso crea el bucket donde se guardará el estado de `dev`, así que no puede guardar su propio estado en él. Por eso usa **estado local**.

```bash
# Opción A: tfvars en este worktree
cp bootstrap/terraform.tfvars.example bootstrap/terraform.tfvars
# Edita bootstrap/terraform.tfvars y pon tu project_id real (este fichero no se versiona).
# Opción B: TF_VAR_project_id y TF_VAR_environment ya exportadas (paso 2.1); no crees terraform.tfvars.

terraform -chdir=bootstrap init
terraform -chdir=bootstrap plan -out=tfplan      # esperado: Plan: 15 to add, 0 to change, 0 to destroy
terraform -chdir=bootstrap apply tfplan          # solo con aprobación explícita
terraform -chdir=bootstrap output state_bucket_name   # turnix-dev-tfstate
```

Las 15 altas son las 14 APIs y el bucket.

**Re-aplicar el bootstrap por las nuevas APIs.** Si el bootstrap ya se aplicó antes de añadir `iam`, `iamcredentials` y `sts` (despliegue continuo), hay que repetir `plan` y `apply` con el mismo estado local. Es idempotente: el plan esperado es `Plan: 3 to add, 0 to change, 0 to destroy` (solo las tres APIs, sin tocar el bucket). Debe hacerse **antes** de aplicar `envs/dev`, porque el módulo `ci-identity` las necesita.

**Re-aplicar el bootstrap para el back.** Igual con `run` y `artifactregistry` (cambio `back-skeleton`): si el bootstrap ya estaba aplicado, el plan esperado es `Plan: 2 to add, 0 to change, 0 to destroy` (solo esas dos APIs). Debe hacerse **antes** del `apply` de `envs/dev` que crea el repositorio de imágenes y el servicio del back.

**Re-aplicar el bootstrap para autenticación y base de datos.** Igual con `identitytoolkit`, `sqladmin`, `servicenetworking` y `compute` (cambio `auth-database-infra`): si el bootstrap ya estaba aplicado, el plan esperado es `Plan: 4 to add, 0 to change, 0 to destroy` (solo esas cuatro APIs). Debe hacerse **antes** del `apply` de `envs/dev` que crea Identity Platform, la red y Cloud SQL.

**Estado local:** queda en `bootstrap/terraform.tfstate` (o, con el paso 2.1, en `~/.config/turnix/bootstrap-dev.tfstate` a través del enlace). **No lo borres** y **no lo versiones**: ya está ignorado por git en [`.gitignore`](.gitignore). Si se pierde, consulta [`docs/guides/deploy-dev.md` §9](../docs/guides/deploy-dev.md#9-si-se-pierde-el-estado-local-del-bootstrap).

**Si el apply queda a medias** (por ejemplo, se habilitan las APIs pero el bucket falla por facturación):

1. El estado local ya guarda lo que sí se creó. No hay que deshacer nada.
2. Corrige la causa (por ejemplo, vincula la facturación).
3. Genera un **plan nuevo**. El `tfplan` anterior ya no sirve, porque se calculó con un estado que ha cambiado.
4. El plan nuevo muestra solo lo que falta (por ejemplo, `Plan: 1 to add`). Revísalo y aplícalo.

```bash
terraform -chdir=bootstrap plan -out=tfplan
terraform -chdir=bootstrap apply tfplan          # solo con aprobación explícita
```

## 4. Entorno `dev`

**Qué hace:** activa Firebase en el proyecto y crea el site de Firebase Hosting `turnix-dev-web`. El estado se guarda en el bucket del bootstrap, bajo el prefijo `envs/dev`. Detalle en [`envs/dev/README.md`](envs/dev/README.md).

```bash
# Opción A: tfvars y backend.hcl en este worktree
cp envs/dev/terraform.tfvars.example envs/dev/terraform.tfvars
cp envs/dev/backend.hcl.example envs/dev/backend.hcl
# Edita envs/dev/terraform.tfvars y pon tu project_id real y el github_repository_id
# (id numérico del repositorio: gh api repos/<owner>/<repo> --jq .id).
# backend.hcl ya apunta a bucket = "turnix-dev-tfstate". Ninguno de los dos se versiona.
terraform -chdir=envs/dev init -reconfigure -backend-config=backend.hcl

# Opción B: TF_VAR_* exportadas y backend fijo (paso 2.1); sin terraform.tfvars ni backend.hcl
terraform -chdir=envs/dev init -reconfigure -backend-config="$HOME/.config/turnix/backend-dev.hcl"

terraform -chdir=envs/dev plan -out=tfplan
terraform -chdir=envs/dev apply tfplan           # solo con aprobación explícita
terraform -chdir=envs/dev output                 # site_id, default_url, workload_identity_provider, deploy_service_account_email,
                                                 # back_deploy_service_account_email, region, back_url, back_image_repository,
                                                 # db_instance_connection_name, db_name, db_user y back_admin_job_name
```

**Por qué `-reconfigure`:** si antes hiciste `init -backend=false` (paso 8) u otro `init` con otra configuración de backend, Terraform recordaría la anterior y pediría migrar el estado. `-reconfigure` usa la configuración de `backend.hcl` sin intentar migrar nada.

**Plan esperado si Firebase ya estaba activo** (lo habitual si el proyecto se creó desde la consola de Firebase):

```
module.hosting.google_firebase_project.this will be imported
module.hosting.google_firebase_hosting_site.this will be created
module.ci_identity.google_iam_workload_identity_pool.github will be created
module.registry.google_artifact_registry_repository.this will be created
module.back.google_cloud_run_v2_service.this will be created
...
Plan: 1 to import, 28 to add, 0 to change, 0 to destroy.
```

Las 16 altas son el site, las 6 piezas de la identidad de despliegue del front (pool, proveedor, service account, binding `workloadIdentityUser` y los dos roles de proyecto `firebasehosting.admin` y `serviceusage.serviceUsageConsumer`), las 4 del back (repositorio `turnix-dev-images`, service account `turnix-dev-back`, servicio `turnix-dev-back` y binding `allUsers` con `roles/run.invoker`) y las 5 de la identidad de despliegue del back (service account `turnix-dev-back-deploy`, su binding `workloadIdentityUser` y sus tres roles **de recurso**: `roles/artifactregistry.writer` sobre `turnix-dev-images`, `roles/run.developer` sobre `turnix-dev-back` y `roles/iam.serviceAccountUser` sobre la SA `turnix-dev-back`; ningún rol de proyecto). Las 12 altas restantes son las de autenticación y base de datos (cambio `auth-database-infra`): la configuración de Identity Platform, las 4 piezas de la red (VPC `turnix-dev-vpc`, subred `turnix-dev-run`, rango de acceso privado a servicios y su conexión), las 3 de la BD (instancia `turnix-dev-db`, base de datos `turnix` y usuario IAM de la SA del back), el job `turnix-dev-back-admin` y los 3 roles de proyecto de la SA del back (`roles/cloudsql.client`, `roles/cloudsql.instanceUser` y `roles/firebaseauth.admin`). Con todo lo anterior ya aplicado, el plan muestra solo esas **12 altas** y **1 cambio in situ** (`~`) en el servicio `turnix-dev-back` (variables `DB_*` y salida a la VPC), sin destrucciones; cada persona de `db_studio_users` añade 1 usuario IAM y 2 roles de proyecto.

**El import:** [`envs/dev/imports.tf`](envs/dev/imports.tf) declara un bloque `import`. Su efecto es que, si Firebase ya existe, Terraform lo **adopta** en el estado en lugar de intentar crearlo. Sin el bloque, el apply fallaría con "already exists". Tras el primer apply el bloque ya no hace nada, así que es seguro dejarlo. Si Firebase no estaba activo, verás `29 to add`, y también es correcto.

**El `site_id` es global** en todo Firebase. Si `turnix-dev-web` ya lo usa otro proyecto, el apply falla. En ese caso pon otro valor en `envs/dev/terraform.tfvars` (por ejemplo, `site_id = "turnix-dev-web-2"`), repite el `plan` y usa ese mismo valor en los pasos 5, 6 y 7. Solo se admiten minúsculas, dígitos y guiones. Los orígenes CORS del back (`CORS_ALLOWED_ORIGINS`) se derivan de ese `site_id`, así que se ajustan solos.

**El back tras el primer `apply`:** el servicio `turnix-dev-back` se crea con la imagen pública `us-docker.pkg.dev/cloudrun/container/hello`, porque todavía no hay ninguna imagen en `turnix-dev-images`. Es público (`allUsers` con `roles/run.invoker`, la autenticación la hará la aplicación), escala a cero (`min_instance_count = 0`, máximo 2), usa `/health` como sonda de vida y recibe `CORS_ALLOWED_ORIGINS = "https://<site_id>.web.app,https://<site_id>.firebaseapp.com"`. Su service account `turnix-dev-back` tiene solo los roles de proyecto `roles/cloudsql.client`, `roles/cloudsql.instanceUser` y `roles/firebaseauth.admin`, sale a la VPC con Direct VPC egress (`PRIVATE_RANGES_ONLY`) y recibe `DB_INSTANCE_CONNECTION_NAME`, `DB_NAME` y `DB_USER` en claro: se conecta a Cloud SQL con el Cloud SQL Python Connector y autenticación IAM, **sin contraseña** (no hay ningún secreto de BD).

**Pasos manuales tras el `apply` (autenticación y base de datos):** privilegios SQL iniciales desde Cloud SQL Studio (propiedad de la base de datos `turnix` para el usuario IAM del back y lectura para las personas), comprobar que el registro público está desactivado (`accounts:signUp` → `ADMIN_ONLY_OPERATION`), comprobar Cloud SQL Studio con `SELECT 1` y actualizar la imagen del job `turnix-dev-back-admin` con `gcloud run jobs update --image`. Procedimiento completo en [`docs/guides/deploy-dev.md`](../docs/guides/deploy-dev.md) (§4.4). La instancia tiene `deletion_protection = true` también en `dev`.

### 4.1. Publicar el back en Cloud Run

**Qué hace:** [`back/scripts/deploy-back.sh`](../back/scripts/deploy-back.sh) `<project_id> <region> [version]` construye la imagen de [`../back/`](../back/) con Docker local para `linux/amd64` y `APP_VERSION=<version>`, la etiqueta como `<region>-docker.pkg.dev/<project_id>/turnix-dev-images/back:<version>`, la sube (`docker push`) y la despliega con `gcloud run services update turnix-dev-back --image ...`. La versión por defecto es `<X.Y.Z>-<sha7>`, que calcula [`back/scripts/back-version.sh`](../back/scripts/back-version.sh): la `version` de `[project]` en `back/pyproject.toml` y los 7 primeros caracteres del commit (p. ej. `0.3.0-3f2c1ab`); si no la puede calcular, no se invoca ni `docker` ni `gcloud`. El pipeline usa el mismo script. Los dos scripts son del back ([`back/README.md`](../back/README.md)) y sus tests son pytest: `(cd ../back && uv run pytest tests/unit/scripts)`. Si un paso falla, los siguientes no se ejecutan. El script lee `back/` pero no lo modifica.

**Por qué Docker local + push:** la imagen que se sube es exactamente la que se puede probar antes en local con `docker run` (ver [`back/README.md`](../back/README.md)). Terraform ignora los cambios de imagen que hace `gcloud` (`lifecycle.ignore_changes` en [`modules/run-service/`](modules/run-service/)), así que un `plan` posterior no vuelve a la imagen `hello`.

**Preparación, una vez por máquina:** Docker debe poder subir al repositorio de la región con tus credenciales de `gcloud`:

```bash
gcloud auth configure-docker europe-southwest1-docker.pkg.dev
```

**Publicar** (desde `arch/`; el script localiza la raíz del repositorio por su propia ruta):

```bash
bash ../back/scripts/back-version.sh                                           # p. ej. 0.3.0-3f2c1ab
bash ../back/scripts/deploy-back.sh "$PROJECT_ID" europe-southwest1            # versión = <X.Y.Z>-<sha7> de HEAD
bash ../back/scripts/deploy-back.sh "$PROJECT_ID" europe-southwest1 0.3.0-3f2c1ab  # versión explícita
```

**Comprobar el back:**

```bash
BACK_URL="$(terraform -chdir=envs/dev output -raw back_url)"
curl -sf "$BACK_URL/health"         # {"status":"ok"}
curl -sf "$BACK_URL/api/v1/ping"    # {"message":"pong","version":"<versión publicada>"}
```

**Vuelta atrás del back** (solo con aprobación explícita; detalle en [`docs/guides/deploy-dev.md` §8 y §11.7](../docs/guides/deploy-dev.md#117-vuelta-atrás)):

- **Opción preferente: dirigir todo el tráfico a la revisión anterior** (inmediato, sin build):

  ```bash
  gcloud run revisions list --service turnix-dev-back --region europe-southwest1 --project "$PROJECT_ID"
  gcloud run services update-traffic turnix-dev-back --to-revisions <revision_anterior>=100 \
    --region europe-southwest1 --project "$PROJECT_ID"
  ```

  El tráfico queda **fijado** a esa revisión: la siguiente publicación (a mano o desde `deploy-back.yml`) crea una revisión nueva que no recibe tráfico, y la verificación del pipeline falla con *versión esperada …, recibida …*. Antes de volver a desplegar, devuelve el tráfico a la última revisión:

  ```bash
  gcloud run services update-traffic turnix-dev-back --to-latest \
    --region europe-southwest1 --project "$PROJECT_ID"
  ```

- **Alternativa: republicar el commit bueno desde un `git worktree`.** `deploy-back.sh` construye siempre a partir del `back/` del árbol en el que se ejecuta, así que lanzarlo desde el checkout actual con una versión antigua etiquetaría código nuevo con esa versión. Hazlo desde un árbol de trabajo en el commit bueno, sin pasar versión (se calcula la de ese commit):

  ```bash
  git worktree add ../../turnix-rollback <sha-bueno>
  (cd ../../turnix-rollback && bash back/scripts/deploy-back.sh "$PROJECT_ID" europe-southwest1)   # versión = <X.Y.Z>-<sha7> de <sha-bueno>
  git worktree remove ../../turnix-rollback
  ```

Con el despliegue continuo activo, el siguiente push a `main` vuelve a publicar lo que haya en `main`: corrige `main` con una `hotfix/*` o desactiva antes el workflow.

Si faltan argumentos, `docker` o `gcloud`, o la versión no es una etiqueta de Docker válida, el script termina con error sin publicar nada.

## 5. Publicar el front

**Qué hace:** [`front/scripts/deploy.sh`](../front/scripts/deploy.sh) valida los argumentos, exige `VITE_API_BASE_URL` (URL del back) en el entorno y comprueba que la Firebase CLI está instalada. Después compila la aplicación (`pnpm build`, con `VITE_APP_ENV` y `VITE_API_BASE_URL`), asocia el *target* `web` de [`front/firebase.json`](../front/firebase.json) al site indicado (`firebase target:apply`) y publica `front/dist` con `firebase deploy --only hosting:web`. El `.firebaserc` que genera `target:apply` no se versiona. Los detalles están en [`front/README.md`](../front/README.md).

**Por qué fuera de Terraform:** el contenido no forma parte de la infraestructura. Terraform crea el site y el `front` publica su build; así una nueva versión de la app no toca el estado de Terraform, y `arch/` no depende del build del `front`.

**Preparación, una vez por clon.** Corepack activa pnpm sin `sudo`, y las dependencias se instalan en `front/`:

```bash
corepack enable pnpm
(cd ../front && pnpm install)
```

**Publicar.** El script se ejecuta desde `front/`, que es donde están `package.json` y `firebase.json`. Para no salir de `arch/`, se lanza en un subshell `( cd ../front && ... )`, que vuelve a `arch/` al terminar. El `site_id` se lee de la salida de Terraform, para usar siempre el site que se creó en el paso 4:

```bash
SITE_ID="$(terraform -chdir=envs/dev output -raw site_id)"   # normalmente turnix-dev-web
BACK_URL="$(terraform -chdir=envs/dev output -raw back_url)" # URL *.run.app del back
(cd ../front && VITE_API_BASE_URL="$BACK_URL" bash scripts/deploy.sh "$PROJECT_ID" "$SITE_ID")
```

Si faltan argumentos, `VITE_API_BASE_URL` o la Firebase CLI, el script termina con error sin publicar nada. Los mensajes concretos están en [`front/README.md`](../front/README.md).

## 6. Despliegue continuo desde `main`

**Qué hace:** en cada push a `main` (merge de `release/*` o `hotfix/*`), [`deploy-front.yml`](../.github/workflows/deploy-front.yml) repite las comprobaciones del front y, solo si pasan, publica en el site de `dev` con el mismo `front/scripts/deploy.sh` (con `VITE_API_BASE_URL` tomada de la variable `BACK_API_URL` del entorno `dev` de GitHub) y verifica la URL. En cada PR contra `develop` o `main`, [`ci.yml`](../.github/workflows/ci.yml) ejecuta sin desplegar las comprobaciones del front, las del back (job `back`, [`back-checks.yml`](../.github/workflows/back-checks.yml): `ruff`, `mypy`, `pytest` y contrato OpenAPI al día) y las de los propios workflows.

En paralelo, y sin depender del front, [`deploy-back.yml`](../.github/workflows/deploy-back.yml) repite las comprobaciones del back ([`back-checks.yml`](../.github/workflows/back-checks.yml)) y, solo si pasan, calcula la versión con [`back/scripts/back-version.sh`](../back/scripts/back-version.sh), publica con [`back/scripts/deploy-back.sh`](../back/scripts/deploy-back.sh) (paso 4.1) y verifica con [`verify-back.sh`](../.github/scripts/verify-back.sh) que `/health` responde 200 y que `/api/v1/ping` sirve esa misma versión (con reintentos acotados). Cada pipeline tiene su propio grupo de concurrencia (`deploy-front-dev`, `deploy-back-dev`): dos despliegues del mismo componente se serializan sin cancelarse.

**Por qué sin claves:** el pipeline se autentica con Workload Identity Federation. GitHub emite un token OIDC de corta duración, el proveedor `github` solo lo acepta si viene de este repositorio (por id numérico) y de `refs/heads/main`, y cada job suplanta su propia SA: `turnix-dev-front-deploy` (front) o `turnix-dev-back-deploy` (back, solo con roles sobre su repositorio de imágenes, su servicio y su SA de ejecución). No hay ninguna clave en GitHub ni en el repositorio.

**Qué hay que hacer una vez** (lo hace el humano, con aprobación):

1. Re-aplicar el bootstrap por las nuevas APIs (paso 3).
2. Aplicar `envs/dev` (paso 4).
3. Crear el entorno `dev` en GitHub y copiar las salidas de Terraform a sus variables (identificadores, no secretos):

```bash
gh variable set GCP_PROJECT_ID --env dev --body "$PROJECT_ID"
gh variable set FIREBASE_SITE_ID --env dev --body "$(terraform -chdir=envs/dev output -raw site_id)"
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --env dev --body "$(terraform -chdir=envs/dev output -raw workload_identity_provider)"
gh variable set GCP_DEPLOY_SERVICE_ACCOUNT --env dev --body "$(terraform -chdir=envs/dev output -raw deploy_service_account_email)"
# Back (deploy-back.yml)
gh variable set GCP_REGION --env dev --body "$(terraform -chdir=envs/dev output -raw region)"
gh variable set GCP_BACK_DEPLOY_SERVICE_ACCOUNT --env dev --body "$(terraform -chdir=envs/dev output -raw back_deploy_service_account_email)"
```

4. Tras publicar el back por primera vez (paso 4.1) y **antes del siguiente merge en `main`**, crear la variable `BACK_API_URL` con la URL del back. La usan los dos pipelines (el front la pasa a su build y el back verifica en ella la versión publicada). Sin ella, `deploy-front.yml` y `deploy-back.yml` fallan antes de autenticarse con un error que nombra `BACK_API_URL` (igual que `deploy-back.yml` sin `GCP_REGION` o `GCP_BACK_DEPLOY_SERVICE_ACCOUNT`):

```bash
gh variable set BACK_API_URL --env dev --body "$(terraform -chdir=envs/dev output -raw back_url)"
```

El primer despliegue, la protección recomendada de ramas, el diagnóstico y la vuelta atrás del pipeline se explican en la sección de despliegue continuo de [`docs/guides/deploy-dev.md`](../docs/guides/deploy-dev.md).

> El pool de Workload Identity queda 30 días en *soft delete* si se destruye y su id no se puede reutilizar mientras tanto: no destruyas `module.ci_identity` salvo necesidad ([`modules/ci-identity/README.md`](modules/ci-identity/README.md)).

## 7. Comprobar

```bash
# 1) La página principal responde y su <title> contiene "Turnix"
curl -s "https://${SITE_ID}.web.app" | grep -o '<title>[^<]*'

# 2) Una ruta profunda también responde 200: el rewrite SPA (** → /index.html) funciona
curl -s -o /dev/null -w '%{http_code}\n' "https://${SITE_ID}.web.app/cualquier/ruta"
```

Y el back (paso 4.1): `curl -sf "$BACK_URL/health"` y `curl -sf "$BACK_URL/api/v1/ping"`. Para comprobar el front contra el back, abre `https://${SITE_ID}.web.app/estado` en el navegador con sesión iniciada: la página de estado muestra el estado del API («API: pong (versión …)») y la consola no muestra errores de CORS. La página inicial (`/`) lleva a la aplicación y no muestra el estado del API.

**Por qué la segunda comprobación:** el front es una SPA y las rutas las resuelve React en el navegador. Si el rewrite de `front/firebase.json` no estuviera aplicado, una URL como `/cualquier/ruta` daría 404 al recargar la página.

También puedes abrir `https://turnix-dev-web.web.app` en el navegador.

**No lo confundas con el site por defecto.** Al activar Firebase desde la consola se crea un site con el nombre del proyecto (`https://<project_id>.web.app`). Terraform no lo gestiona y el front no se publica en él. Turnix usa su propio site, `turnix-dev-web`.

## 8. Verificación local sin credenciales

Antes de pedir un apply, o tras cambiar algo en `arch/`, comprueba la calidad sin tocar Google Cloud. Son los comandos de la sección *Comandos* de [`AGENTS.md`](AGENTS.md):

```bash
terraform fmt -check -recursive
terraform -chdir=bootstrap init -backend=false
terraform -chdir=bootstrap validate
terraform -chdir=bootstrap test
terraform -chdir=modules/hosting init -backend=false
terraform -chdir=modules/hosting validate
terraform -chdir=modules/hosting test
terraform -chdir=modules/ci-identity init -backend=false
terraform -chdir=modules/ci-identity validate
terraform -chdir=modules/ci-identity test
terraform -chdir=modules/registry init -backend=false
terraform -chdir=modules/registry validate
terraform -chdir=modules/registry test
terraform -chdir=modules/run-service init -backend=false
terraform -chdir=modules/run-service validate
terraform -chdir=modules/run-service test
terraform -chdir=modules/run-job init -backend=false
terraform -chdir=modules/run-job validate
terraform -chdir=modules/run-job test
terraform -chdir=modules/network init -backend=false
terraform -chdir=modules/network validate
terraform -chdir=modules/network test
terraform -chdir=modules/database init -backend=false
terraform -chdir=modules/database validate
terraform -chdir=modules/database test
terraform -chdir=modules/identity init -backend=false
terraform -chdir=modules/identity validate
terraform -chdir=modules/identity test
terraform -chdir=envs/dev init -backend=false
terraform -chdir=envs/dev validate
terraform -chdir=envs/dev test
bash envs/dev/tests/import_test.sh               # el plan importa Firebase en lugar de crearlo y configura ci_identity, el back, la red, la BD, Identity Platform y el job
bash scripts/tests/create_release_test.sh        # create-release.sh con remoto bare local y gh/uv falsos
bash scripts/tests/dev_local_test.sh             # dev-local.sh con docker, uv, pnpm, firebase, curl y ss falsos

# --config con ruta absoluta: sin él, tflint --recursive no carga el ruleset google en los subdirectorios
tflint --init && tflint --recursive --config "$(pwd)/.tflint.hcl"
checkov -d .
shellcheck envs/dev/tests/*.sh scripts/*.sh scripts/tests/*.sh
```

Los workflows de CI/CD se comprueban desde la raíz del repositorio (`cd ..`), con `actionlint` instalado de una release fijada:

```bash
actionlint
python3 -m unittest discover -s .github/tests -p 'test_*.py'
bash .github/tests/verify_site_test.sh
bash .github/tests/verify_back_test.sh
shellcheck .github/scripts/*.sh .github/tests/*.sh
```

Los tests usan proveedores simulados (`mock_provider`) y `command = plan`, así que no necesitan credenciales. Las pruebas del script de publicación del front viven en `front/` (ver [`front/README.md`](../front/README.md)) y las de los scripts de publicación del back, en `back/` (pytest: `(cd ../back && uv run pytest tests/unit/scripts)`; ver [`back/README.md`](../back/README.md)). Después de esto, vuelve a hacer `init -reconfigure` con tu `-backend-config` (`backend.hcl` o `"$HOME/.config/turnix/backend-dev.hcl"`) en `envs/dev` antes del siguiente plan real (paso 4).

## 9. Vuelta atrás y avisos

- **Lee siempre el plan.** Si aparece algún `destroy` o un reemplazo (`-/+`, `must be replaced`), **para** y consúltalo antes de aplicar. Así lo exigen los guardrails de [`AGENTS.md`](AGENTS.md).
- **Parar el despliegue continuo:** `gh workflow disable deploy-front.yml` y/o `gh workflow disable deploy-back.yml`. Para revocar el acceso del pipeline a Google Cloud, se quita el binding `workloadIdentityUser` (con aprobación).
- **Volver a una versión anterior del back:** preferiblemente `gcloud run services update-traffic` a la revisión anterior (y `--to-latest` antes del siguiente despliegue, o su verificación fallará); como alternativa, `back/scripts/deploy-back.sh` ejecutado desde un `git worktree` en el commit bueno, nunca desde el checkout actual (paso 4.1).
- **Retirar el front publicado:** `firebase hosting:disable --site "$SITE_ID" --project "$PROJECT_ID"` deja de servir el contenido y mantiene el site.
- **Destruir `dev`** (solo con aprobación explícita): `terraform -chdir=envs/dev destroy`. El site tiene `deletion_policy = "DELETE"`: se **borra**, y su `site_id` puede no quedar libre para reutilizarlo enseguida. El servicio del back tiene `deletion_protection = false` en `dev` y también se borra; el repositorio `turnix-dev-images` se borra con sus imágenes. La instancia de Cloud SQL `turnix-dev-db` **no** se borra: tiene `deletion_protection = true` (en Terraform y en la API) también en `dev`, y cualquier plan que la destruya o la reemplace se detiene y se consulta.
- **El bucket de estado no se destruye:** tiene `prevent_destroy = true`, y Terraform se niega a generar un plan que lo elimine. Es intencionado: perderlo supondría perder el estado de `dev`. Las APIs tampoco se deshabilitan al destruir (`disable_on_destroy = false`).

## 10. Crear una release

Las releases siguen GitFlow (`release/<X.Y.Z>` sale de `develop` y vuelve a `main` **y** a `develop`) y se crean siempre con la skill `create-release`, que redacta la sección del CHANGELOG, pide confirmación y ejecuta [`scripts/create-release.sh`](scripts/create-release.sh). El script se puede lanzar desde cualquier directorio del repositorio y necesita `git`, `gh` autenticado y `uv`. Nunca hace merge, `push --force` ni borra ramas remotas.

**Fase 1: preparar la release** (con el árbol de trabajo limpio):

```bash
# notas.md: sección de Keep a Changelog sin el título (### Añadido, ### Cambiado…),
# fuera del repositorio o en una ruta ignorada, para no ensuciar el árbol.
bash scripts/create-release.sh 0.2.0 12 /tmp/notas.md
```

Qué hace, en orden:

1. **Valida sin efectos**: versión `X.Y.Z` mayor que el último tag `v*` (comparación semver), nº de issue numérico, fichero de notas con contenido, árbol limpio, `git`/`gh`/`uv` en el `PATH`, y que no existan ni el tag `vX.Y.Z` ni la rama `release/X.Y.Z` (local o en `origin`). Si algo falla, sale con error sin crear nada.
2. **Crea `release/X.Y.Z` desde `origin/develop` e integra `origin/main`** (`Merge main en release/X.Y.Z`), para que la PR contra `main` no tenga conflictos y la PR contra `develop` devuelva lo que solo estaba en `main`. Si hay conflicto, aborta el merge, borra la rama local, vuelve a la rama inicial y no hace push: sincroniza antes `main` y `develop` con una PR.
3. **Versiones**: primer `"version"` de `front/package.json` y `version` de `[project]` en `back/pyproject.toml`; después `uv lock` en `back/`. Commit `#<nº> :: Versión X.Y.Z`.
4. **CHANGELOG.md**: inserta `## [X.Y.Z] - <fecha>` con las notas antes de la última versión y el enlace `[X.Y.Z]` a la GitHub Release (el repositorio sale de `gh repo view`). Commit `#<nº> :: CHANGELOG de la versión X.Y.Z`. La fecha es la de hoy (`date +%F`); la variable `RELEASE_DATE=AAAA-MM-DD` la sustituye (la usan los tests).
5. **Push** de `release/X.Y.Z` (sin `--force`) y **dos PRs**: `#<nº> :: Release X.Y.Z` contra `main` y `#<nº> :: Release X.Y.Z en develop` contra `develop`, con la sección del CHANGELOG, `Refs #<nº>` y las instrucciones de merge. Muestra sus URLs y vuelve a la rama inicial.

Si algo falla antes del push, el script deshace la rama local y vuelve a la rama inicial (p. ej. si `uv lock` no tiene red, se puede reintentar tal cual). Si falla después del push, la rama queda en `origin` y el mensaje indica qué PR falta crear.

**Orden de merge (lo hace el humano):** ambas PRs con **«Create a merge commit»** (nunca squash ni rebase, para no romper la ascendencia), **primero la de `main`** (dispara los despliegues del front y del back) y **después la de `develop`**.

**Fase 2: tag y GitHub Release** (tras el merge en `main`):

```bash
bash scripts/create-release.sh tag 0.2.0
```

Comprueba que el tag no existe y que la PR de `release/0.2.0` contra `main` está mergeada; entonces ejecuta `gh release create v0.2.0 --target <SHA completo de origin/main> --title v0.2.0` con la sección `0.2.0` del `CHANGELOG.md` de `main` como notas (GitHub crea el tag `v0.2.0`). Recuerda mergear también la PR contra `develop` si sigue abierta.

Pruebas del script (sin red ni GitHub: remoto `bare` local y `gh`/`uv` falsos):

```bash
bash scripts/tests/create_release_test.sh
shellcheck scripts/create-release.sh scripts/tests/create_release_test.sh
```

## 11. Arrancar Turnix en local

**Qué hace:** [`scripts/dev-local.sh`](scripts/dev-local.sh) levanta todo Turnix en tu máquina con un solo comando y sin tocar ningún recurso real: Postgres 17 en Docker (`turnix-local-db`, puerto 5434, volumen `turnix-local-db-data`), las migraciones, el emulador de Firebase Auth (proyecto `demo-turnix`, 9099, interfaz en 4000), el superadministrador local `admin@example.com` (solo si falta), el back (8000) y el front (`http://localhost:5173`). Ctrl+C lo para todo y el emulador guarda sus cuentas para el siguiente arranque. Necesita `docker`, `uv`, `pnpm`, `firebase` y `curl`. Registros y datos en `${XDG_STATE_HOME:-$HOME/.local/state}/turnix-local`. Uso, variables y resolución de problemas: [`docs/guides/local-dev.md`](../docs/guides/local-dev.md).

```bash
bash scripts/dev-local.sh            # arranca (o reutiliza) todo
bash scripts/dev-local.sh --reset    # borra datos del emulador y la BD y arranca de cero
bash scripts/dev-local.sh --help
```

## 12. Más información

- [`docs/guides/deploy-dev.md`](../docs/guides/deploy-dev.md): guía de referencia completa (permisos, recuperación del estado del bootstrap, despliegue continuo…).
- [`bootstrap/README.md`](bootstrap/README.md), [`modules/hosting/README.md`](modules/hosting/README.md), [`modules/ci-identity/README.md`](modules/ci-identity/README.md), [`modules/registry/README.md`](modules/registry/README.md), [`modules/run-service/README.md`](modules/run-service/README.md), [`modules/run-job/README.md`](modules/run-job/README.md), [`modules/network/README.md`](modules/network/README.md), [`modules/database/README.md`](modules/database/README.md), [`modules/identity/README.md`](modules/identity/README.md), [`envs/dev/README.md`](envs/dev/README.md): detalle de cada pieza de infraestructura.
- [`../docs/adr/0001-ci-cd-github-actions-wif.md`](../docs/adr/0001-ci-cd-github-actions-wif.md): decisión de CI/CD con GitHub Actions y Workload Identity Federation.
- [`../docs/adr/0003-acceso-privado-base-de-datos.md`](../docs/adr/0003-acceso-privado-base-de-datos.md): acceso privado a la base de datos (Direct VPC egress, Cloud SQL Python Connector con autenticación IAM, job de administración y Cloud SQL Studio).
- [`front/README.md`](../front/README.md): cómo se compila, prueba y publica el front.
- [`back/README.md`](../back/README.md): cómo se ejecuta el back en local (proceso y contenedor).
- [`AGENTS.md`](AGENTS.md): reglas, convenciones y guardrails de `arch/`.
