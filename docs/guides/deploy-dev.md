# Guía de despliegue del entorno `dev`

Procedimiento completo para desplegar el entorno `dev` de Turnix en Google Cloud con Firebase Hosting y publicar en él la aplicación web (`front/`) (cambio de OpenSpec `gcp-static-deploy`, specs `web-hosting` y `web-app-shell`, issue #1).

> **Esta guía la ejecuta una persona.** `terraform apply`, `terraform destroy`, `terraform import` y `firebase deploy` modifican recursos reales: solo se ejecutan con aprobación explícita del humano responsable. Los agentes de IA solo pueden ejecutar `validate`, `test` y `plan` (ver [`AGENTS.md`](../../AGENTS.md), sección 5, *Infraestructura*).

En los ejemplos se usa el proyecto ficticio `turnix-dev-example`; sustitúyelo por el ID real del proyecto de `dev`, que **nunca** se versiona.

Para la guía práctica paso a paso, con los comandos listos para copiar, consulta [`arch/README.md`](../../arch/README.md); esta guía es la referencia completa (permisos, recuperación y resolución de problemas). El detalle del front está en [`front/README.md`](../../front/README.md).

## 1. Visión general

```mermaid
flowchart LR
    A[Requisitos previos<br/>herramientas y credenciales] --> B[arch/bootstrap<br/>estado local, una sola vez]
    B -->|bucket turnix-dev-tfstate| C[arch/envs/dev<br/>init / plan / apply]
    C -->|salida site_id| D[front/scripts/deploy.sh<br/>pnpm build + firebase deploy]
    D --> E[Comprobación<br/>title y ruta profunda]
```

| Pieza | Ruta | Qué hace |
|---|---|---|
| Bootstrap | [`arch/bootstrap/`](../../arch/bootstrap/) | Habilita las APIs base y crea el bucket `turnix-dev-tfstate` del estado remoto. Estado **local**. |
| Módulo de hosting | [`arch/modules/hosting/`](../../arch/modules/hosting/) | Activa Firebase sobre el proyecto existente y crea el site de Firebase Hosting. |
| Entorno `dev` | [`arch/envs/dev/`](../../arch/envs/dev/) | Instancia el módulo `hosting` e importa Firebase si ya está activo (`imports.tf`); estado remoto en el bucket del bootstrap con prefijo `envs/dev`. |
| Aplicación web | [`front/`](../../front/) | SPA React; [`front/scripts/deploy.sh`](../../front/scripts/deploy.sh) la compila y la publica con la Firebase CLI usando [`front/firebase.json`](../../front/firebase.json). |

Nada de esto crea el proyecto GCP, la organización ni la facturación: el proyecto de `dev` ya debe existir con facturación activa.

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
| Google Cloud CLI (`gcloud`) | — | Credenciales ADC para Terraform | `gcloud --version` |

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

[`arch/bootstrap/`](../../arch/bootstrap/) habilita las APIs `serviceusage`, `cloudresourcemanager`, `storage`, `firebase` y `firebasehosting` (con `disable_on_destroy = false`) y crea el bucket `turnix-<environment>-tfstate`: región UE, versionado, acceso uniforme, `public_access_prevention = "enforced"`, `force_destroy = false` y `prevent_destroy = true`. Detalle en su [README](../../arch/bootstrap/README.md).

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
terraform -chdir=bootstrap plan -out=tfplan    # revisar: 6 recursos a crear (5 APIs + bucket)
terraform -chdir=bootstrap apply tfplan        # solo con aprobación explícita
terraform -chdir=bootstrap output -raw state_bucket_name   # → turnix-dev-tfstate
```

La salida `state_bucket_name` es el valor de `bucket` que necesita `arch/envs/dev/backend.hcl`.

> Guarda una copia de `arch/bootstrap/terraform.tfstate` fuera del repositorio (no contiene secretos, pero facilita recuperar la gestión del bootstrap). Si se pierde, ver la [sección 9](#9-si-se-pierde-el-estado-local-del-bootstrap).

## 4. Entorno `dev`: init, plan y apply

[`arch/envs/dev/`](../../arch/envs/dev/) instancia el módulo [`hosting`](../../arch/modules/hosting/README.md), que gestiona `google_firebase_project` (Firebase sobre el proyecto; si ya está activo se importa, ver [4.1](#41-import-de-firebase-ya-activo-importstf)) y crea `google_firebase_hosting_site`. Detalle en su [README](../../arch/envs/dev/README.md).

Variables (`arch/envs/dev/variables.tf`):

| Variable | Obligatoria | Por defecto | Notas |
|---|---|---|---|
| `project_id` | sí | — | Sin valor, `plan` falla pidiendo la variable. |
| `region` | no | `europe-southwest1` | Misma lista cerrada de regiones UE que el bootstrap. |
| `site_id` | no | `turnix-dev-web` | Solo minúsculas, dígitos y guiones (`^[a-z0-9-]+$`, validado en el módulo). **Es global en Firebase**: si `turnix-dev-web` ya está ocupado por otro proyecto, el `apply` falla; cambia el valor en `terraform.tfvars` (p. ej. `turnix-dev-web-2`) y repite `plan`/`apply`. |

Salidas: `site_id` (segundo argumento de `front/scripts/deploy.sh`) y `default_url` (`https://<site_id>.web.app`).

El estado se guarda en el backend `gcs` con prefijo `envs/dev` (fijado en `arch/envs/dev/backend.tf`); el bucket llega por `backend.hcl`, que no se versiona.

### 4.1. Import de Firebase ya activo (`imports.tf`)

Si el proyecto se creó desde la consola de Firebase, Firebase ya está activo y crear `google_firebase_project` fallaría con *already exists*. Por eso [`arch/envs/dev/imports.tf`](../../arch/envs/dev/imports.tf) declara un bloque `import` que **adopta** el proyecto Firebase existente en el estado en lugar de crearlo (design D7):

```hcl
import {
  to = module.hosting.google_firebase_project.this
  id = "projects/${var.project_id}"
}
```

- El primer `plan` debe mostrar `Plan: 1 to import, 1 to add, 0 to change, 0 to destroy`: se importa Firebase y se crea el site `turnix-dev-web` (o el `site_id` configurado). Si el plan muestra cualquier destrucción o reemplazo, no se aplica.
- Es **idempotente**: tras el primer `apply` el recurso ya está en el estado y el bloque no hace nada; los planes siguientes no vuelven a importar.
- No hace falta ningún `terraform import` manual.

> **Site por defecto.** Un proyecto creado desde la consola de Firebase tiene ya un site de Hosting por defecto con el mismo nombre que el proyecto (`<project_id>`, p. ej. `turnix-dev-example.web.app`). Terraform **no** lo gestiona ni lo toca. El front se publica en el site propio de Turnix, `turnix-dev-web` (`https://turnix-dev-web.web.app`); no confundas ambas URLs al comprobar el despliegue.

### 4.2. Pasos

Desde la carpeta `arch/` (como en la sección *Comandos* de [`arch/AGENTS.md`](../../arch/AGENTS.md)):

```bash
cd arch
cp envs/dev/backend.hcl.example envs/dev/backend.hcl             # bucket = "turnix-dev-tfstate" (salida del bootstrap)
cp envs/dev/terraform.tfvars.example envs/dev/terraform.tfvars   # project_id real; site_id si hace falta
terraform -chdir=envs/dev init -reconfigure -backend-config=backend.hcl
terraform -chdir=envs/dev plan -out=tfplan     # esperado: Plan: 1 to import, 1 to add, 0 to change, 0 to destroy
terraform -chdir=envs/dev apply tfplan         # solo con aprobación explícita
terraform -chdir=envs/dev output site_id
terraform -chdir=envs/dev output default_url
```

Con `-chdir`, la ruta de `-backend-config=backend.hcl` se resuelve dentro de `envs/dev/`. `-reconfigure` evita que Terraform intente migrar el estado si antes se hizo `init -backend=false` (verificación local, [sección 7](#7-verificación-local-de-calidad-sin-credenciales)) u otro `init` con otra configuración de backend; tras la verificación local hay que repetir este `init` antes del siguiente plan real.

## 5. Publicar el front

[`front/scripts/deploy.sh`](../../front/scripts/deploy.sh) recibe `<project_id> <site_id> [app_env]` y:

1. Valida los argumentos y comprueba que `firebase` y `pnpm` están instalados.
2. Ejecuta `pnpm build` con `VITE_APP_ENV=<app_env>` (por defecto `dev`). `VITE_APP_ENV` es configuración **pública** que se incrusta en el bundle (la página muestra el entorno); nunca se ponen secretos en variables `VITE_*`. Si el build falla, no publica nada.
3. Asocia el *target* `web` de [`front/firebase.json`](../../front/firebase.json) al site: `firebase target:apply hosting web <site_id> --project <project_id>`. Esto genera `front/.firebaserc`, que está ignorado por git y no se versiona.
4. Publica `front/dist` con `firebase deploy --only hosting:web --project <project_id> --non-interactive`.

`front/firebase.json` reescribe cualquier ruta a `/index.html` (SPA) y fija las cabeceras de caché (`index.html` sin caché, `/assets/**` inmutables). El contenido se publica **fuera del estado de Terraform**: Terraform crea el site y el front publica su build, así que una versión nueva de la app no toca el estado (design D3). Detalle en [`front/README.md`](../../front/README.md).

Desde la carpeta `arch/`, igual que en [`arch/README.md`](../../arch/README.md) (solo con aprobación explícita):

```bash
cd arch
PROJECT_ID=turnix-dev-example
SITE_ID="$(terraform -chdir=envs/dev output -raw site_id)"   # normalmente turnix-dev-web
(cd ../front && bash scripts/deploy.sh "$PROJECT_ID" "$SITE_ID")
```

El subshell `( cd ../front && ... )` ejecuta el script desde `front/` y vuelve a `arch/` al terminar.

Errores del script, sin llegar a publicar nada:

| Situación | Código de salida | Mensaje |
|---|---|---|
| Faltan `project_id` o `site_id`, o sobran argumentos | `2` | `Uso: deploy.sh <project_id> <site_id> [app_env]` |
| Firebase CLI no instalada | `1` | `Error: no se encuentra la Firebase CLI (firebase). Instálala con: npm install -g firebase-tools` |
| pnpm no disponible | `1` | `Error: no se encuentra pnpm. Actívalo con: corepack enable pnpm` |
| Falla el build | `1` | `Error: el build ha fallado; no se publica nada.` |

## 6. Comprobación

```bash
# 1) La página principal responde y su <title> contiene "Turnix"
curl -s "https://${SITE_ID}.web.app" | grep -o '<title>[^<]*'

# 2) Una ruta profunda también devuelve 200 (rewrite SPA ** → /index.html)
curl -s -o /dev/null -w '%{http_code}\n' "https://${SITE_ID}.web.app/cualquier/ruta"
```

La primera debe mostrar un `<title>` con `Turnix`; la segunda, `200`. Si el rewrite de `front/firebase.json` no estuviera aplicado, la ruta profunda daría `404` al recargar. Comprueba la URL del site de Turnix (`turnix-dev-web` o el `site_id` configurado), no la del site por defecto `<project_id>.web.app`. En el navegador, la página muestra `Turnix` y el entorno `dev`. Tras el primer despliegue la URL puede tardar unos minutos en servir el contenido.

## 7. Verificación local de calidad (sin credenciales)

Antes de abrir una PR que toque `arch/` o `front/`, desde la carpeta `arch/` (sección *Comandos* de [`arch/AGENTS.md`](../../arch/AGENTS.md)):

```bash
cd arch
terraform fmt -check -recursive

# init + validate + test en cada raíz/módulo (mock_provider, command = plan).
# En modules/hosting el lock no se versiona, así que el init es imprescindible.
terraform -chdir=bootstrap init -backend=false
terraform -chdir=bootstrap validate
terraform -chdir=bootstrap test
terraform -chdir=modules/hosting init -backend=false
terraform -chdir=modules/hosting validate
terraform -chdir=modules/hosting test
terraform -chdir=envs/dev init -backend=false
terraform -chdir=envs/dev validate
terraform -chdir=envs/dev test
bash envs/dev/tests/import_test.sh   # el plan importa Firebase en lugar de crearlo

# tflint: obligatorio pasar --config con ruta absoluta; sin él no se carga
# el ruleset google en los subdirectorios
tflint --init && tflint --recursive --config "$(pwd)/.tflint.hcl"

checkov -d .

shellcheck envs/dev/tests/*.sh
```

Y para el front, desde `front/` (ver [`front/README.md`](../../front/README.md)):

```bash
cd ../front
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm build
```

`pnpm test` incluye el test de `scripts/deploy.sh` (sin desplegar nada) y `pnpm test:e2e` usa Playwright contra `vite preview` en local, sin tocar ningún entorno real.

`bash envs/dev/tests/import_test.sh` comprueba, en la salida `-verbose` de `envs/dev/tests/import.tftest.hcl`, que el plan importa `module.hosting.google_firebase_project.this` (no lo crea) y que el resumen es `Plan: 1 to import, 1 to add, 0 to change, 0 to destroy.`; los mock providers no pueden importar de verdad, así que no necesita credenciales. Todos los comandos deben terminar en verde; cualquier regla de checkov omitida lleva su justificación en el código (p. ej. `CKV_GCP_62` en `arch/bootstrap/main.tf`).

## 8. Vuelta atrás

Siempre con aprobación explícita del humano. De menor a mayor impacto:

1. **Dejar de servir el front** (el site y la infraestructura se mantienen):

   ```bash
   firebase hosting:disable --site <site_id> --project turnix-dev-example
   ```

   Para volver a servirlo basta con repetir la [publicación](#5-publicar-el-front).

2. **Eliminar la infraestructura de `dev`** gestionada por Terraform:

   ```bash
   cd arch
   terraform -chdir=envs/dev plan -destroy -out=tfplan-destroy   # revisar qué se destruye
   terraform -chdir=envs/dev apply tfplan-destroy
   ```

   - El site `turnix-dev-web` **se borra de verdad**: `google_firebase_hosting_site` usa `deletion_policy = "DELETE"` (valor por defecto del provider, que el módulo no cambia), así que el destroy elimina el site y su contenido publicado. Como `site_id` es global, puede que no vuelva a estar disponible enseguida para recrearlo.
   - El site por defecto `<project_id>` no está en el estado de Terraform y no se toca.
   - Revisa en el plan qué acción aparece para `module.hosting.google_firebase_project.this` antes de aplicar.
   - Las APIs habilitadas por el bootstrap no se deshabilitan (`disable_on_destroy = false`).

3. **Bootstrap:** el bucket de estado **no se destruye** (`prevent_destroy = true`, `force_destroy = false`). Eliminarlo exigiría un cambio de código revisado en una PR y no forma parte de esta guía.

## 9. Si se pierde el estado local del bootstrap

Los recursos reales siguen existiendo; solo se ha perdido el `terraform.tfstate` local. No hay riesgo inmediato: `arch/envs/dev` sigue funcionando porque solo necesita el bucket.

- Volver a ejecutar `terraform apply` del bootstrap **sin estado** no sirve: las APIs se reconcilian sin problema, pero la creación del bucket `turnix-dev-tfstate` falla porque ya existe.
- Para recuperar la gestión con Terraform, se reimportan los recursos en un estado local nuevo (con aprobación explícita; `import` solo modifica el estado, no los recursos):

  ```bash
  cd arch
  # bootstrap/terraform.tfvars con los mismos valores que el apply original
  terraform -chdir=bootstrap init
  terraform -chdir=bootstrap import google_storage_bucket.tfstate turnix-dev-example/turnix-dev-tfstate
  for api in serviceusage cloudresourcemanager storage firebase firebasehosting; do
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

## 11. Referencias

- Cambio de OpenSpec: [`openspec/changes/gcp-static-deploy/`](../../openspec/changes/gcp-static-deploy/) (`proposal.md`, `design.md`, `tasks.md`).
- Reglas de infraestructura: [`arch/AGENTS.md`](../../arch/AGENTS.md).
- Arquitectura de despliegue: [`docs/architecture.md`](../architecture.md).
