# Módulo `database`

Cloud SQL para PostgreSQL del entorno (spec `database-infrastructure`; design D3, D4, D5 y D6 del cambio `auth-database-infra` y [ADR 0003](../../../docs/adr/0003-acceso-privado-base-de-datos.md)). **Solo IP privada**, conexiones cifradas, backups automáticos, protección contra borrado y **autenticación IAM sin contraseñas**: Terraform no crea ningún usuario `BUILT_IN`, ninguna contraseña ni ningún secreto. No contiene valores de entorno: todo llega por variables desde `envs/<entorno>`.

## Recursos

| Recurso | Detalle |
|---|---|
| `google_sql_database_instance.this` | Instancia `turnix-<entorno>-db`, `POSTGRES_17`, edición `ENTERPRISE`, tier por variable, zonal, disco `PD_SSD` de `disk_size_gb` GB con autoaumento. `ipv4_enabled = false`, `private_network` = la VPC recibida, `ssl_mode = "ENCRYPTED_ONLY"`, sin redes autorizadas. Backups automáticos y PITR por variable. `deletion_protection` (Terraform) y `deletion_protection_enabled` (API) según `deletion_protection` (true por defecto). Etiquetas `app=turnix`, `env`, `component=database`, `managed-by=terraform` en `user_labels`. |
| `google_sql_database.this` | Base de datos `database_name` (`turnix` por defecto). |
| `google_sql_user.service_account` | Por cada entrada de `iam_service_accounts`: usuario `CLOUD_IAM_SERVICE_ACCOUNT` cuyo nombre es el email de la SA **sin** `.gserviceaccount.com` (p. ej. `turnix-dev-back@turnix-dev-example.iam`). |
| `google_sql_user.person` | Por cada email de `iam_users`: usuario `CLOUD_IAM_USER` (personas que consultan con Cloud SQL Studio). |

### Flags de la instancia

- `cloudsql.iam_authentication = on` (autenticación IAM de base de datos).
- Auditoría: `log_connections`, `log_disconnections`, `log_checkpoints`, `log_lock_waits`, `log_hostname` y `log_duration` a `on`; `log_min_duration_statement = -1`; `log_temp_files = 0`; `log_min_messages` y `log_min_error_statement` a `error`; `log_error_verbosity = default`; `log_statement = ddl`.

Se declaran como bloques estáticos (no `dynamic`) para que checkov los evalúe. Omisiones de checkov justificadas en línea: `CKV_GCP_79` (la regla no reconoce `POSTGRES_17`, última GA) y `CKV_GCP_110` (pgAudit, fuera del alcance de este cambio).

### Conexión del back

El back se conecta con el **Cloud SQL Python Connector** (`ip_type=PRIVATE`, `enable_iam_auth=True`) usando las salidas `connection_name` (`DB_INSTANCE_CONNECTION_NAME`), `database_name` (`DB_NAME`) e `iam_service_account_user_names` (`DB_USER`). Los roles `roles/cloudsql.client` y `roles/cloudsql.instanceUser` se conceden **fuera** del módulo (en `envs/<entorno>`).

### Privilegios SQL iniciales (paso manual)

Un usuario IAM se crea sin privilegios sobre los objetos. Una sola vez tras el primer `apply`, el humano concede desde Cloud SQL Studio la propiedad de la base de datos al usuario del back y lectura a las personas (design D5). El procedimiento está en [`docs/guides/deploy-dev.md`](../../../docs/guides/deploy-dev.md).

`google_sql_user` del provider fijado tiene el argumento `database_roles`, pero solo asigna **pertenencia a roles**: no permite transferir la propiedad de la base de datos. La única forma de dársela al back con él sería `cloudsqlsuperuser`, que excede el mínimo privilegio, así que el módulo no lo usa y se mantiene el paso manual.

Las APIs `sqladmin.googleapis.com` y `servicenetworking.googleapis.com` se habilitan en [`arch/bootstrap/`](../../bootstrap/), no en el módulo. La red y el acceso privado a servicios los crea el módulo [`network`](../network/).

## Entradas

| Nombre | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `project_id` | `string` | — (obligatoria) | ID del proyecto GCP existente. |
| `region` | `string` | — (obligatoria) | Región de la instancia; solo regiones de países de la UE. |
| `environment` | `string` | — (obligatoria) | `dev` o `prod`. |
| `private_network` | `string` | — (obligatoria) | Id de la VPC con acceso privado a servicios (salida `network_id` de `network`). |
| `tier` | `string` | — (obligatoria) | Tier de la instancia (`db-f1-micro` en dev). |
| `disk_size_gb` | `number` | `10` | Tamaño inicial del disco (entero ≥ 10). |
| `pitr_enabled` | `bool` | `false` | Recuperación a un punto en el tiempo; obligatoria en `prod`. |
| `deletion_protection` | `bool` | `true` | Protección contra borrado (Terraform y API). |
| `database_name` | `string` | `turnix` | Base de datos del back. |
| `iam_service_accounts` | `map(string)` | `{}` | Clave estable => email de SA (solo `*.gserviceaccount.com`). |
| `iam_users` | `list(string)` | `[]` | Emails de personas con usuario IAM. Valores reales solo en el `terraform.tfvars` no versionado. |

## Salidas

| Nombre | Descripción |
|---|---|
| `instance_name` | Nombre de la instancia (`turnix-<entorno>-db`). |
| `connection_name` | `<proyecto>:<región>:turnix-<entorno>-db` (`DB_INSTANCE_CONNECTION_NAME`), compuesto con valores conocidos en el plan. |
| `private_ip_address` | IP privada de la instancia. |
| `database_name` | Nombre de la base de datos (`DB_NAME`). |
| `iam_service_account_user_names` | Mapa clave => usuario de BD de cada SA (`DB_USER`). |
| `iam_users` | Mapa nombre => tipo de todos los usuarios IAM gestionados. |

Ninguna salida contiene credenciales.

## Ejemplo de uso

```hcl
module "database" {
  source = "../../modules/database"

  project_id      = "turnix-dev-example"
  region          = "europe-southwest1"
  environment     = "dev"
  private_network = module.network.network_id
  tier            = "db-f1-micro"

  iam_service_accounts = {
    back = module.back.service_account_email
  }
  iam_users = var.db_studio_users
}
```

## Tests

```bash
terraform -chdir=arch/modules/database init -backend=false
terraform -chdir=arch/modules/database validate
terraform -chdir=arch/modules/database test   # mock_provider, command = plan, sin credenciales
```

- `tests/database.tftest.hcl`: escenarios *Instancia sin IP pública*, *Región fuera de la UE rechazada*, *Base de datos planificada* y *Flag de autenticación IAM*; backups, `deletion_protection`, PITR y tier por variable, etiquetas, usuarios IAM de SA y de personas sin contraseña ni `BUILT_IN`, ninguna persona por defecto, salidas y validación de entradas.
