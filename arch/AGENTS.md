# AGENTS.md — arch/

Lee primero el [`AGENTS.md` de la raíz](../AGENTS.md). Este fichero define cómo se escribe la infraestructura y sus guardrails propios. Solo modificas ficheros dentro de `arch/`.

## Propósito

Infraestructura como código (Terraform) para desplegar Turnix en Google Cloud según [`docs/architecture.md`](../docs/architecture.md):

Cloud Run (`back`, `solver`) · Cloud SQL PostgreSQL · Cloud Tasks · Firebase Hosting · Firebase Auth / Identity Platform · Secret Manager · Artifact Registry · VPC / conectividad privada · IAM · Logging/Monitoring.

## Stack

- **Terraform ≥ 1.9**, providers `hashicorp/google` y `google-beta` con versiones fijadas.
- Estado remoto en **GCS** por entorno, con versionado del bucket y bloqueo.
- Calidad: `terraform fmt`, `terraform validate`, **tflint** (con ruleset de Google), **checkov** o **trivy config** para seguridad.

## Estructura

```
arch/
├── modules/                  ← módulos reutilizables, sin valores de entorno
│   ├── network/              ← VPC, subred, acceso privado a servicios
│   ├── database/             ← Cloud SQL PostgreSQL, usuarios, backups
│   ├── run-service/          ← Cloud Run service genérico (usado por back y solver)
│   ├── tasks-queue/          ← cola de Cloud Tasks
│   ├── hosting/              ← Firebase Hosting site
│   ├── identity/             ← Firebase Auth / Identity Platform
│   ├── secrets/              ← definición de secretos (sin valores)
│   ├── registry/             ← Artifact Registry
│   └── monitoring/           ← alertas y dashboards
├── envs/
│   ├── dev/                  ← main.tf, variables.tf, terraform.tfvars, backend.tf
│   └── prod/
└── bootstrap/                ← bucket de estado y APIs base (se aplica una sola vez, a mano)
```

## Convenciones

- Nombres de recursos: `turnix-<entorno>-<componente>` (p. ej. `turnix-prod-solver`).
- Etiquetas obligatorias en todo recurso que las admita: `app=turnix`, `env`, `component`, `managed-by=terraform`.
- Región por defecto `europe-southwest1` como variable; datos siempre en la UE.
- Cada módulo con `variables.tf` (con `description` y `type`), `outputs.tf` y `README.md`.
- Sin valores codificados dentro de los módulos; todo lo específico de entorno vive en `envs/<entorno>`.

## Requisitos de seguridad (no negociables)

- **Una service account por componente** con permisos mínimos:
  - `back`: cliente de Cloud SQL, acceso a sus propios secretos, crear tareas en la cola y `iam.serviceAccountUser` sobre la SA de invocación de Cloud Tasks.
  - SA de invocación de Cloud Tasks: `run.invoker` **solo** sobre el `solver`.
  - `solver`: sin acceso a Cloud SQL ni a secretos de BD; solo emite tokens OIDC propios para los callbacks (que el `back` verifica en la aplicación).
- `solver`: ingress interno / sin acceso público (`allUsers` prohibido).
- `back`: público (el front lo llama), pero la autenticación la hace la aplicación.
- Cloud SQL **sin IP pública**, con backups automáticos y PITR en `prod`, `deletion_protection = true` en `prod`.
- Secret Manager: Terraform crea los secretos y sus permisos, **nunca sus valores**. Los valores se cargan fuera de Terraform.
- Nada de roles primitivos (`owner`, `editor`) asignados a service accounts.
- Ningún secreto en `.tfvars`, outputs ni variables por defecto; outputs sensibles marcados `sensitive = true`.

## Comandos

Todos se ejecutan desde `arch/`.

```bash
# Bootstrap (estado local; el apply lo hace solo el humano, una vez)
terraform -chdir=bootstrap init
terraform -chdir=bootstrap plan -out=tfplan   # requiere credenciales y terraform.tfvars

# envs/dev con backend remoto (requiere credenciales, backend.hcl y terraform.tfvars)
terraform -chdir=envs/dev init -backend-config=backend.hcl
terraform -chdir=envs/dev plan -out=tfplan    # permitido; revisar el plan antes de pedir el apply

# Verificación sin credenciales, en cada raíz/módulo (bootstrap, modules/hosting, envs/dev)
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

# Lint y seguridad
# --config con ruta absoluta: con --recursive, tflint busca .tflint.hcl en cada
# directorio y, sin él, no carga el ruleset google en los subdirectorios.
tflint --init && tflint --recursive --config "$(pwd)/.tflint.hcl"
checkov -d .                  # o: trivy config .
shellcheck smoke/*.sh smoke/tests/*.sh
bash smoke/tests/deploy_test.sh
```

## Definición de terminado

- `fmt`, `validate`, `tflint` y el escáner de seguridad en verde.
- `terraform plan` de `dev` generado y resumido en el informe (recursos creados / modificados / destruidos).
- README de cada módulo nuevo o modificado actualizado.

## Guardrails

- **Prohibido** ejecutar `terraform apply`, `destroy`, `import`, `state rm/mv` o cualquier comando `gcloud` que modifique recursos sin aprobación explícita del humano en esa misma conversación.
- Cualquier plan que **destruya o reemplace** Cloud SQL, buckets de estado o secretos se detiene y se reporta, aunque sea en `dev`.
- No crear recursos fuera de los descritos en `docs/architecture.md`; si hace falta uno nuevo, se para y se propone (cambio de OpenSpec + ADR).
- No subir `.terraform/`, `*.tfstate`, `tfplan` ni credenciales (asegurar `.gitignore`).
- No modificar código de `back/`, `solver/` ni `front/` (Dockerfiles incluidos): si el despliegue necesita algo de ellos, se reporta.
