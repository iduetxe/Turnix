# arch — Guía práctica para desplegar `dev`

Esta guía explica paso a paso cómo repetir el despliegue de `dev` en Google Cloud: **qué hace** cada paso y **por qué** se hace así. La referencia completa, con más detalle de permisos y de recuperación, está en [`docs/guides/deploy-dev.md`](../docs/guides/deploy-dev.md).

Todos los comandos se ejecutan **desde `arch/`**. Para que se puedan copiar tal cual, el ID del proyecto va en una variable de shell. Sustituye el valor de ejemplo por el ID real de tu proyecto, pero **no lo escribas nunca en ficheros versionados**:

```bash
cd arch
PROJECT_ID=turnix-dev-example
```

> Ningún paso de `apply` se ejecuta sin la aprobación explícita del humano (ver [`AGENTS.md`](AGENTS.md)). Antes de aplicar, lee siempre el plan.

## 0. Qué se despliega

El despliegue tiene tres piezas, que se ejecutan en este orden:

```mermaid
flowchart LR
  B["bootstrap/<br/>APIs + bucket de estado<br/>(estado local)"] --> D["envs/dev/<br/>Firebase + site de Hosting<br/>(estado en el bucket)"]
  D --> S["smoke/<br/>página de prueba<br/>(firebase deploy)"]
```

| Paso | Carpeta | Qué crea | Con qué |
|---|---|---|---|
| 1 | [`bootstrap/`](bootstrap/) | Habilita las APIs base y crea el bucket `turnix-dev-tfstate`, donde se guarda el estado de Terraform de `dev`. | Terraform, estado local |
| 2 | [`envs/dev/`](envs/dev/) | Activa Firebase en el proyecto (o lo importa si ya estaba activo) y crea el site de Hosting `turnix-dev-web`. Usa el módulo [`modules/hosting/`](modules/hosting/). | Terraform, estado remoto en el bucket |
| 3 | [`smoke/`](smoke/) | Publica una página estática de prueba en ese site. | Firebase CLI |

**Qué NO hace:** no crea el proyecto GCP, ni la organización, ni la cuenta de facturación. El proyecto ya debe existir y tú aportas su ID. Tampoco despliega `front`, `back` ni `solver`: la página de prueba solo sirve para validar el proceso de punta a punta.

## 1. Requisitos

### 1.1. Herramientas

| Herramienta | Para qué | Comprobar |
|---|---|---|
| Terraform ≥ 1.9 | Crear la infraestructura | `terraform version` |
| gcloud | Credenciales, facturación y comprobaciones | `gcloud version` |
| Firebase CLI (`firebase-tools`) | Publicar la página | `firebase --version` |
| tflint, checkov, shellcheck | Verificación local de calidad (paso 7) | `tflint --version`, `checkov --version`, `shellcheck --version` |

### 1.2. Permisos

En un proyecto de `dev` personal lo más sencillo es ser **Owner**. Si no, necesitas los roles granulares que se detallan en [`docs/guides/deploy-dev.md` §2.3](../docs/guides/deploy-dev.md#23-permisos-en-el-proyecto-de-dev): habilitar APIs, administrar Storage y administrar Firebase.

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

En el resto de la guía el proyecto se pasa siempre de forma explícita: `project_id` en `terraform.tfvars` para Terraform y `--project` para `firebase` (lo hace `smoke/deploy.sh`).

## 3. Bootstrap (una sola vez por proyecto)

**Qué hace:** habilita las APIs `serviceusage`, `cloudresourcemanager`, `storage`, `firebase` y `firebasehosting`, y crea el bucket `turnix-dev-tfstate` con versionado, acceso uniforme, acceso público bloqueado y protección contra borrado. Detalle en [`bootstrap/README.md`](bootstrap/README.md).

**Por qué va aparte:** este paso crea el bucket donde se guardará el estado de `dev`, así que no puede guardar su propio estado en él. Por eso usa **estado local**.

```bash
cp bootstrap/terraform.tfvars.example bootstrap/terraform.tfvars
# Edita bootstrap/terraform.tfvars y pon tu project_id real (este fichero no se versiona).

terraform -chdir=bootstrap init
terraform -chdir=bootstrap plan -out=tfplan      # esperado: Plan: 6 to add, 0 to change, 0 to destroy
terraform -chdir=bootstrap apply tfplan          # solo con aprobación explícita
terraform -chdir=bootstrap output state_bucket_name   # turnix-dev-tfstate
```

Las 6 altas son las 5 APIs y el bucket.

**Estado local:** queda en `bootstrap/terraform.tfstate`. **No lo borres** y **no lo versiones**: ya está ignorado por git en [`.gitignore`](.gitignore). Si se pierde, consulta [`docs/guides/deploy-dev.md` §9](../docs/guides/deploy-dev.md#9-si-se-pierde-el-estado-local-del-bootstrap).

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
cp envs/dev/terraform.tfvars.example envs/dev/terraform.tfvars
cp envs/dev/backend.hcl.example envs/dev/backend.hcl
# Edita envs/dev/terraform.tfvars y pon tu project_id real.
# backend.hcl ya apunta a bucket = "turnix-dev-tfstate". Ninguno de los dos se versiona.

terraform -chdir=envs/dev init -reconfigure -backend-config=backend.hcl
terraform -chdir=envs/dev plan -out=tfplan
terraform -chdir=envs/dev apply tfplan           # solo con aprobación explícita
terraform -chdir=envs/dev output                 # site_id y default_url
```

**Por qué `-reconfigure`:** si antes hiciste `init -backend=false` (paso 7) u otro `init` con otra configuración de backend, Terraform recordaría la anterior y pediría migrar el estado. `-reconfigure` usa la configuración de `backend.hcl` sin intentar migrar nada.

**Plan esperado si Firebase ya estaba activo** (lo habitual si el proyecto se creó desde la consola de Firebase):

```
module.hosting.google_firebase_project.this will be imported
module.hosting.google_firebase_hosting_site.this will be created
Plan: 1 to import, 1 to add, 0 to change, 0 to destroy.
```

**El import:** [`envs/dev/imports.tf`](envs/dev/imports.tf) declara un bloque `import`. Su efecto es que, si Firebase ya existe, Terraform lo **adopta** en el estado en lugar de intentar crearlo. Sin el bloque, el apply fallaría con "already exists". Tras el primer apply el bloque ya no hace nada, así que es seguro dejarlo. Si Firebase no estaba activo, verás `2 to add`, y también es correcto.

**El `site_id` es global** en todo Firebase. Si `turnix-dev-web` ya lo usa otro proyecto, el apply falla. En ese caso pon otro valor en `envs/dev/terraform.tfvars` (por ejemplo, `site_id = "turnix-dev-web-2"`), repite el `plan` y usa ese mismo valor en los pasos 5 y 6. Solo se admiten minúsculas, dígitos y guiones.

## 5. Publicar la página de prueba

**Qué hace:** [`smoke/deploy.sh`](smoke/deploy.sh) valida los argumentos y comprueba que la Firebase CLI está instalada. Después genera `smoke/firebase.json` con el site indicado (no se versiona) y ejecuta `firebase deploy --only hosting --project <project_id>`. Así se publica [`smoke/public/`](smoke/public/).

**Por qué fuera de Terraform:** el contenido no forma parte de la infraestructura. Así no se acopla al estado de Terraform, y el flujo es el mismo que usará el `front`.

```bash
SITE_ID="$(terraform -chdir=envs/dev output -raw site_id)"   # normalmente turnix-dev-web
bash smoke/deploy.sh "$PROJECT_ID" "$SITE_ID"
```

Errores que puede dar el script (no publica nada en ninguno de ellos):

- `Uso: deploy.sh <project_id> <site_id>`: falta algún argumento.
- `Error: site_id no válido ...` o `Error: project_id no válido ...`: formato incorrecto.
- `Error: no se encuentra la Firebase CLI (firebase) ...`: instala `firebase-tools`.

## 6. Comprobar

```bash
curl -sf "https://${SITE_ID}.web.app" | grep Turnix && echo "OK"
```

También puedes abrir `https://turnix-dev-web.web.app` en el navegador: debe mostrar "Turnix" y "Entorno: dev".

**No lo confundas con el site por defecto.** Al activar Firebase desde la consola se crea un site con el nombre del proyecto (`https://<project_id>.web.app`). Terraform no lo gestiona y no recibe la página de prueba. Turnix usa su propio site, `turnix-dev-web`.

## 7. Verificación local sin credenciales

Antes de pedir un apply, o tras cambiar algo en `arch/`, comprueba la calidad sin tocar Google Cloud. Son los comandos de la sección *Comandos* de [`AGENTS.md`](AGENTS.md):

```bash
terraform fmt -check -recursive
terraform -chdir=bootstrap init -backend=false
terraform -chdir=bootstrap validate
terraform -chdir=bootstrap test
terraform -chdir=modules/hosting init -backend=false
terraform -chdir=modules/hosting validate
terraform -chdir=modules/hosting test
terraform -chdir=envs/dev init -backend=false
terraform -chdir=envs/dev validate
terraform -chdir=envs/dev test
bash envs/dev/tests/import_test.sh               # el plan importa Firebase en lugar de crearlo

# --config con ruta absoluta: sin él, tflint --recursive no carga el ruleset google en los subdirectorios
tflint --init && tflint --recursive --config "$(pwd)/.tflint.hcl"
checkov -d .
shellcheck smoke/*.sh smoke/tests/*.sh envs/dev/tests/*.sh
bash smoke/tests/deploy_test.sh
```

Los tests usan proveedores simulados (`mock_provider`) y `command = plan`, así que no necesitan credenciales. Después de esto, vuelve a hacer `init -reconfigure -backend-config=backend.hcl` en `envs/dev` antes del siguiente plan real (paso 4).

## 8. Vuelta atrás y avisos

- **Lee siempre el plan.** Si aparece algún `destroy` o un reemplazo (`-/+`, `must be replaced`), **para** y consúltalo antes de aplicar. Así lo exigen los guardrails de [`AGENTS.md`](AGENTS.md).
- **Retirar la página:** `firebase hosting:disable --site "$SITE_ID" --project "$PROJECT_ID"` deja de servir el contenido y mantiene el site.
- **Destruir `dev`** (solo con aprobación explícita): `terraform -chdir=envs/dev destroy`. El site tiene `deletion_policy = "DELETE"`: se **borra**, y su `site_id` puede no quedar libre para reutilizarlo enseguida.
- **El bucket de estado no se destruye:** tiene `prevent_destroy = true`, y Terraform se niega a generar un plan que lo elimine. Es intencionado: perderlo supondría perder el estado de `dev`. Las APIs tampoco se deshabilitan al destruir (`disable_on_destroy = false`).

## 9. Más información

- [`docs/guides/deploy-dev.md`](../docs/guides/deploy-dev.md): guía de referencia completa (permisos, recuperación del estado del bootstrap…).
- [`bootstrap/README.md`](bootstrap/README.md), [`modules/hosting/README.md`](modules/hosting/README.md), [`envs/dev/README.md`](envs/dev/README.md) y [`smoke/README.md`](smoke/README.md): detalle de cada pieza.
- [`AGENTS.md`](AGENTS.md): reglas, convenciones y guardrails de `arch/`.
