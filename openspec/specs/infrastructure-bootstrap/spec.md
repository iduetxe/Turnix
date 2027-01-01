# infrastructure-bootstrap Specification

## Purpose

Preparar una sola vez cada proyecto GCP de Turnix para que el resto de la infraestructura se gestione con Terraform usando un estado remoto seguro y las APIs base habilitadas.

## Requirements

### Requirement: Bucket de estado remoto por entorno
El bootstrap SHALL crear, para el entorno indicado, un bucket GCS llamado `turnix-<entorno>-tfstate` en una ubicación de la UE, con versionado de objetos activado, acceso uniforme a nivel de bucket y prevención de acceso público forzada.

#### Scenario: Bucket de dev con la configuración segura
- **GIVEN** el bootstrap con `environment = "dev"`, `project_id = "turnix-dev-example"` y `region = "europe-southwest1"`
- **WHEN** se genera el plan
- **THEN** el plan contiene un bucket `turnix-dev-tfstate` en `europe-southwest1` con versionado activado, `uniform_bucket_level_access = true` y `public_access_prevention = "enforced"`

#### Scenario: Ubicación fuera de la UE rechazada
- **WHEN** el bootstrap recibe `region = "us-central1"`
- **THEN** la validación de variables falla con un mensaje que indica que la región debe estar en la UE y no se genera plan

### Requirement: Protección del bucket de estado
El bucket de estado MUST estar protegido contra el borrado accidental: Terraform no SHALL poder destruirlo sin cambiar antes el código, y no SHALL borrar objetos al eliminarse.

#### Scenario: Destrucción bloqueada
- **GIVEN** el bucket de estado de `dev` ya creado
- **WHEN** alguien ejecuta un plan que lo destruiría
- **THEN** Terraform se niega a generar el plan por la protección de ciclo de vida

#### Scenario: Sin borrado forzado de objetos
- **WHEN** se genera el plan del bootstrap
- **THEN** el bucket tiene `force_destroy = false`

### Requirement: Etiquetas obligatorias
Todo recurso del bootstrap que admita etiquetas SHALL llevar `app=turnix`, `env=<entorno>`, `component=<componente>` y `managed-by=terraform`.

#### Scenario: Etiquetas del bucket
- **GIVEN** el bootstrap con `environment = "dev"`
- **WHEN** se genera el plan
- **THEN** el bucket lleva las etiquetas `app=turnix`, `env=dev`, `component=tfstate` y `managed-by=terraform`

### Requirement: APIs base habilitadas
El bootstrap SHALL habilitar en el proyecto las APIs necesarias para gestionar el estado, Firebase Hosting, Firebase Auth / Identity Platform y Cloud SQL con red privada, y no SHALL deshabilitarlas al destruir el bootstrap.

#### Scenario: APIs de dev
- **WHEN** se genera el plan del bootstrap de `dev`
- **THEN** el plan habilita al menos `storage.googleapis.com`, `serviceusage.googleapis.com`, `cloudresourcemanager.googleapis.com`, `firebase.googleapis.com` y `firebasehosting.googleapis.com`, todas con `disable_on_destroy = false`

#### Scenario: APIs de autenticación y base de datos
- **WHEN** se genera el plan del bootstrap de `dev`
- **THEN** el plan habilita además `identitytoolkit.googleapis.com`, `sqladmin.googleapis.com`, `servicenetworking.googleapis.com` y `compute.googleapis.com`, todas con `disable_on_destroy = false`

### Requirement: Sin identificadores reales en el repositorio
El repositorio MUST NOT contener el ID real del proyecto GCP ni el nombre de backend con valores reales; solo plantillas de ejemplo con valores ficticios.

#### Scenario: Ficheros de valores reales ignorados
- **WHEN** se crea `arch/bootstrap/terraform.tfvars`, `arch/envs/dev/terraform.tfvars` o `arch/envs/dev/backend.hcl` con valores reales
- **THEN** `git status` no los muestra como ficheros a añadir, y solo existen versionados sus `*.example` con valores ficticios
