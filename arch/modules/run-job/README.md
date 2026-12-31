# Módulo `run-job`

Cloud Run job genérico que se ejecuta con una **service account existente** (spec `database-infrastructure`, requisito *Job de administración del back*; design D8 del cambio `auth-database-infra` y [ADR 0003](../../../docs/adr/0003-acceso-privado-base-de-datos.md)). Lo usa hoy `turnix-<entorno>-back-admin`: la misma imagen, identidad, red y configuración de BD que el back, para que un operador ejecute comandos del back contra la BD privada sin conectarse a ella desde su equipo. No contiene valores de entorno: todo llega por variables desde `envs/<entorno>`.

## Recursos

| Recurso | Detalle |
|---|---|
| `google_cloud_run_v2_job.this` | Job `turnix-<entorno>-<componente>` ejecutado por `service_account_email`; variables de entorno del mapa `env`; salida opcional a la VPC con Direct VPC egress (`vpc_egress`, igual que [`run-service`](../run-service/)); `max_retries = 0` (un comando de administración no se reintenta solo); `timeout` configurable (600 s por defecto); `deletion_protection` configurable (true por defecto); etiquetas `app=turnix`, `env`, `component`, `managed-by=terraform` en el job y en sus ejecuciones. |

El módulo **no** crea ninguna service account ni ningún binding IAM: solo puede ejecutar el job quien tenga `run.jobs.run` en el proyecto (el humano).

### Imagen y argumentos

La imagen inicial por defecto es `us-docker.pkg.dev/cloudrun/container/job` (muestra pública de Google), para que el primer `apply` no dependa de una imagen del back. El job tiene `lifecycle.ignore_changes` sobre la imagen, los argumentos del contenedor, `client` y `client_version`:

- la imagen se actualiza a mano con `gcloud run jobs update <job> --image=<imagen>` (hasta que el pipeline del back lo haga);
- el operador pasa el comando en cada ejecución: `gcloud run jobs execute <job> --args=<comando> --region=<región> --wait`. La salida queda en Cloud Logging.

Pasos completos en [`docs/guides/deploy-dev.md`](../../../docs/guides/deploy-dev.md) y [`docs/guides/first-superadmin.md`](../../../docs/guides/first-superadmin.md).

## Entradas

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente. |
| `region` | `string` | — (obligatoria) | Región del job; solo regiones de países de la UE. |
| `environment` | `string` | — (obligatoria) | `dev` o `prod`. |
| `component` | `string` | — (obligatoria) | Nombre corto del job (`back-admin`); minúsculas, dígitos y guiones (2–16 caracteres). |
| `service_account_email` | `string` | — (obligatoria) | Email de la SA existente con la que se ejecuta (`*.gserviceaccount.com`). |
| `image` | `string` | `us-docker.pkg.dev/cloudrun/container/job` | Imagen inicial (ignorada tras el primer `apply`). |
| `env` | `map(string)` | `{}` | Variables de entorno **no secretas** del contenedor. |
| `timeout` | `string` | `600s` | Tiempo máximo de cada tarea (segundos con sufijo `s`). |
| `vpc_egress` | `object({ network, subnetwork, egress })` | `null` | Salida a la VPC con Direct VPC egress; `egress`: `PRIVATE_RANGES_ONLY` o `ALL_TRAFFIC`. |
| `deletion_protection` | `bool` | `true` | Protección contra borrado desde Terraform. |

## Salidas

| Nombre | Descripción |
|---|---|
| `job_name` | Nombre del job (`turnix-<entorno>-<componente>`). |

## Ejemplo de uso

```hcl
module "back_admin" {
  source = "../../modules/run-job"

  project_id            = "turnix-dev-example"
  region                = "europe-southwest1"
  environment           = "dev"
  component             = "back-admin"
  service_account_email = module.back.service_account_email
  deletion_protection   = false
  env                   = local.back_env
  vpc_egress            = local.back_vpc_egress
}
```

## Tests

```bash
terraform -chdir=arch/modules/run-job init -backend=false
terraform -chdir=arch/modules/run-job validate
terraform -chdir=arch/modules/run-job test   # mock_provider, command = plan, sin credenciales
```

- `tests/job.tftest.hcl`: job `turnix-dev-back-admin` con la SA recibida, `env` y `vpc_egress`, `max_retries = 0`, timeout, etiquetas, imagen por defecto, `deletion_protection`, salida y validación de entradas.
- Que el módulo no crea ninguna SA ni ningún binding IAM se comprueba en el plan de `envs/dev` ([`envs/dev/tests/import_test.sh`](../../envs/dev/tests/import_test.sh)).
