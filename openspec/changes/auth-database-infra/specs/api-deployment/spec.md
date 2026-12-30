# Spec Delta

## MODIFIED Requirements

### Requirement: Servicio Cloud Run del back con identidad propia
`dev` SHALL desplegar el servicio Cloud Run `turnix-dev-back` ejecutado por la cuenta de servicio dedicada `turnix-dev-back`. Sus únicos roles de proyecto SHALL ser `roles/cloudsql.client`, `roles/cloudsql.instanceUser` (conexión a la BD con autenticación IAM) y `roles/firebaseauth.admin` (crear cuentas y enlaces de contraseña con el Admin SDK), y nunca roles primitivos (`owner`, `editor`).

#### Scenario: Servicio y cuenta de servicio planificados
- **WHEN** se ejecuta `terraform test` de `envs/dev` con proveedores simulados
- **THEN** se planifican la cuenta de servicio `turnix-dev-back` y el servicio `turnix-dev-back` en `europe-southwest1` con `service_account` igual al email de esa cuenta
- **AND** no se planifica ningún `google_project_iam_member` con `roles/owner` ni `roles/editor`

#### Scenario: Roles de proyecto cerrados
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** los `google_project_iam_member` cuyo miembro es la SA `turnix-dev-back` son exactamente tres: `roles/cloudsql.client`, `roles/cloudsql.instanceUser` y `roles/firebaseauth.admin`

## ADDED Requirements

### Requirement: Conexión del back a la base de datos
El servicio del back SHALL salir a la VPC del entorno con Direct VPC egress (solo tráfico a rangos privados) y recibir en claro `DB_INSTANCE_CONNECTION_NAME` (`<proyecto>:<región>:turnix-<entorno>-db`), `DB_NAME = "turnix"` y `DB_USER` (usuario IAM de su service account), para conectarse con el Cloud SQL Python Connector por IP privada y autenticación IAM. No SHALL recibir ninguna contraseña de BD.

#### Scenario: Variables de BD en el servicio
- **GIVEN** `project_id = "turnix-dev-example"` y `region = "europe-southwest1"`
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** el contenedor de `turnix-dev-back` tiene `DB_INSTANCE_CONNECTION_NAME = "turnix-dev-example:europe-southwest1:turnix-dev-db"`, `DB_NAME = "turnix"` y `DB_USER = "turnix-dev-back@turnix-dev-example.iam"`, además de `CORS_ALLOWED_ORIGINS`
- **AND** ninguna variable del contenedor se llama `DB_PASSWORD` ni usa `secret_key_ref`

#### Scenario: Salida a la VPC
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** la plantilla de `turnix-dev-back` tiene `vpc_access` con la red `turnix-dev-vpc`, la subred `turnix-dev-run` y `egress = "PRIVATE_RANGES_ONLY"`

#### Scenario: Módulo sin red por defecto
- **GIVEN** el módulo `run-service` instanciado sin `vpc_egress`
- **WHEN** se ejecuta su `terraform test`
- **THEN** el servicio no tiene bloque `vpc_access`
