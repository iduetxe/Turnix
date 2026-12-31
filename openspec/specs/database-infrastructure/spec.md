# database-infrastructure Specification

## Purpose

Proveer a cada entorno una base de datos PostgreSQL gestionada, accesible solo por red privada y con autenticación IAM sin contraseñas. Solo acceden la identidad del back (servicio y job de administración) y las personas autorizadas, nunca el solver.

## Requirements

### Requirement: Red privada del entorno
Cada entorno SHALL tener una VPC `turnix-<entorno>-vpc` sin subredes automáticas, una subred en la región del entorno para la salida de Cloud Run y un rango reservado de acceso privado a servicios conectado a `servicenetworking.googleapis.com`.

#### Scenario: Red de dev planificada
- **GIVEN** `project_id = "turnix-dev-example"` y `region = "europe-southwest1"`
- **WHEN** se ejecuta `terraform test` del módulo `network` (proveedor simulado, `command = plan`)
- **THEN** se planifican la red `turnix-dev-vpc` con `auto_create_subnetworks = false`, una subred `turnix-dev-run` en `europe-southwest1` con `private_ip_google_access = true`, una dirección global con `purpose = "VPC_PEERING"` y una conexión de service networking sobre ese rango

### Requirement: Cloud SQL solo con IP privada
La instancia `turnix-<entorno>-db` SHALL ser PostgreSQL 17 en la región del entorno, sin IP pública, conectada a la VPC del entorno y aceptando solo conexiones cifradas.

#### Scenario: Instancia sin IP pública
- **WHEN** se ejecuta `terraform test` del módulo `database`
- **THEN** la instancia planificada tiene `database_version = "POSTGRES_17"`, `ip_configuration.ipv4_enabled = false`, `private_network` igual a la VPC recibida y `ssl_mode = "ENCRYPTED_ONLY"`

#### Scenario: Región fuera de la UE rechazada
- **WHEN** el módulo `database` recibe `region = "us-central1"`
- **THEN** la validación de variables falla con un mensaje que indica que la región debe estar en la UE

### Requirement: Protección y copias de la base de datos
La instancia SHALL tener backups automáticos y `deletion_protection` activado; la recuperación a un punto en el tiempo (PITR) SHALL ser configurable por entorno. Ningún plan que destruya o reemplace la instancia se aplica sin aprobación explícita del humano.

#### Scenario: Protección en dev
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** la instancia `turnix-dev-db` tiene backups habilitados y `deletion_protection = true`, y su tier es el indicado por variable (por defecto `db-f1-micro`)

### Requirement: Base de datos del back
La instancia SHALL contener la base de datos `turnix`.

#### Scenario: Base de datos planificada
- **WHEN** se ejecuta `terraform test` del módulo `database`
- **THEN** se planifica la base de datos `turnix` en la instancia

### Requirement: Autenticación IAM sin contraseñas
La instancia SHALL tener activada la autenticación IAM de base de datos (`cloudsql.iam_authentication = on`). Los usuarios de la BD gestionados por Terraform SHALL ser solo de tipo IAM, sin contraseña. Terraform no SHALL crear contraseñas ni secretos de BD, y ninguna salida ni variable SHALL contener credenciales.

#### Scenario: Usuario IAM del back
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** existe un usuario de la instancia `turnix-dev-db` de tipo `CLOUD_IAM_SERVICE_ACCOUNT` cuyo nombre es el email de la SA `turnix-dev-back` sin el sufijo `.gserviceaccount.com`
- **AND** ningún usuario de la instancia es de tipo `BUILT_IN` ni tiene `password`, y no se planifica ningún recurso de Secret Manager

#### Scenario: Flag de autenticación IAM
- **WHEN** se ejecuta `terraform test` del módulo `database`
- **THEN** la instancia tiene el flag `cloudsql.iam_authentication` con valor `on`

### Requirement: Acceso a la BD solo de la identidad del back
De las service accounts del proyecto, solo `turnix-<entorno>-back` SHALL recibir `roles/cloudsql.client` y `roles/cloudsql.instanceUser`. La service account del solver y las de despliegue no SHALL recibir acceso a Cloud SQL.

#### Scenario: Ninguna otra SA con acceso a la BD
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** ningún binding `roles/cloudsql.client` ni `roles/cloudsql.instanceUser` tiene como miembro una service account distinta de `turnix-dev-back`

### Requirement: Consultas manuales con Cloud SQL Studio
Las personas indicadas en una variable del entorno (emails que solo viven en el `terraform.tfvars` no versionado) SHALL tener un usuario de la instancia de tipo `CLOUD_IAM_USER` y los roles `roles/cloudsql.studioUser` y `roles/cloudsql.instanceUser`, para consultar la BD con Cloud SQL Studio sin VM ni túneles. Sin personas indicadas, no se crea ninguno.

#### Scenario: Persona autorizada
- **GIVEN** `db_studio_users = ["ana.perez@example.com"]`
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** existe un usuario `ana.perez@example.com` de tipo `CLOUD_IAM_USER` en `turnix-dev-db` y los bindings de proyecto `roles/cloudsql.studioUser` y `roles/cloudsql.instanceUser` para `user:ana.perez@example.com`

#### Scenario: Sin personas por defecto
- **GIVEN** `db_studio_users` sin indicar
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** no se planifica ningún usuario `CLOUD_IAM_USER` ni ningún binding con miembro `user:`

#### Scenario: Consulta desde la consola
- **GIVEN** la infraestructura de `dev` aplicada y los privilegios SQL iniciales concedidos según la guía
- **WHEN** una persona autorizada abre Cloud SQL Studio sobre `turnix-dev-db`, entra con su usuario IAM en la base de datos `turnix` y ejecuta `SELECT 1`
- **THEN** obtiene el resultado sin haber usado ninguna contraseña

### Requirement: Job de administración del back
Cada entorno SHALL tener un Cloud Run job `turnix-<entorno>-back-admin` ejecutado por la service account del back, con la misma salida a la VPC y la misma configuración de BD que el servicio del back, para que un operador ejecute comandos del back contra la BD privada. Terraform SHALL ignorar los cambios de imagen y de argumentos hechos fuera de él.

#### Scenario: Job planificado con la identidad y la red del back
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** se planifica el job `turnix-dev-back-admin` en `europe-southwest1` con `service_account` igual a la SA `turnix-dev-back`, salida a la subred `turnix-dev-run` y las variables `DB_INSTANCE_CONNECTION_NAME`, `DB_NAME` y `DB_USER` con los mismos valores que el servicio del back

#### Scenario: Ejecución de un comando por el operador
- **GIVEN** la infraestructura de `dev` aplicada, los privilegios SQL iniciales concedidos y la imagen del back con el comando disponible
- **WHEN** el operador ejecuta `gcloud run jobs execute turnix-dev-back-admin --args=<comando>` según la guía
- **THEN** el comando se ejecuta dentro de la VPC con acceso a la BD y su salida queda en Cloud Logging, sin que el operador se conecte a la BD desde su equipo
