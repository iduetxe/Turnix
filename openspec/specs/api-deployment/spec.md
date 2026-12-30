# api-deployment Specification

## Purpose

Describe cómo se despliega el back en Cloud Run del entorno `dev`: imagen en Artifact Registry, identidad propia con mínimo privilegio, exposición pública solo del API y publicación reproducible de nuevas versiones.

## Requirements

### Requirement: Repositorio de imágenes por entorno
La infraestructura de cada entorno SHALL incluir un repositorio Docker de Artifact Registry `turnix-<entorno>-images` en la región del entorno (UE), con las etiquetas `app`, `env`, `component` y `managed-by`.

#### Scenario: Repositorio de dev planificado
- **GIVEN** `project_id = "turnix-dev-example"` y `region = "europe-southwest1"`
- **WHEN** se ejecuta `terraform test` del módulo `registry` (proveedor simulado, `command = plan`)
- **THEN** se planifica un repositorio con `format = "DOCKER"`, `repository_id = "turnix-dev-images"`, `location = "europe-southwest1"` y `labels` con `app = "turnix"`, `env = "dev"`, `component = "images"`, `managed-by = "terraform"`

### Requirement: Servicio Cloud Run del back con identidad propia
`dev` SHALL desplegar el servicio Cloud Run `turnix-dev-back` ejecutado por la cuenta de servicio dedicada `turnix-dev-back`, sin roles de proyecto asignados en este cambio y nunca roles primitivos (`owner`, `editor`).

#### Scenario: Servicio y cuenta de servicio planificados
- **WHEN** se ejecuta `terraform test` de `envs/dev` con proveedores simulados
- **THEN** se planifican la cuenta de servicio `turnix-dev-back` y el servicio `turnix-dev-back` en `europe-southwest1` con `service_account` igual al email de esa cuenta
- **AND** no se planifica ningún `google_project_iam_member` con `roles/owner` ni `roles/editor`

### Requirement: Acceso público solo al API
El servicio del back SHALL admitir invocaciones sin autenticación de plataforma (`allUsers` con `roles/run.invoker`) e ingress `all`, porque la autenticación la hace la aplicación; el módulo genérico SHALL dejar el acceso público desactivado por defecto.

#### Scenario: Back público
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** existe un binding `roles/run.invoker` para `allUsers` sobre `turnix-dev-back`

#### Scenario: Módulo privado por defecto
- **GIVEN** el módulo `run-service` instanciado sin indicar `public`
- **WHEN** se ejecuta su `terraform test`
- **THEN** no se planifica ningún binding para `allUsers`

### Requirement: Configuración del servicio desde Terraform
El servicio del back SHALL recibir `CORS_ALLOWED_ORIGINS` con los dominios del site de Firebase Hosting del entorno (`https://<site_id>.web.app,https://<site_id>.firebaseapp.com`), usar `/health` como sonda de vida y escalar a cero (`min_instance_count = 0`). Terraform SHALL ignorar los cambios de imagen hechos por el script de publicación.

#### Scenario: Orígenes CORS derivados del site
- **GIVEN** `site_id = "turnix-dev-web"`
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** el contenedor del servicio tiene la variable `CORS_ALLOWED_ORIGINS = "https://turnix-dev-web.web.app,https://turnix-dev-web.firebaseapp.com"`, la sonda de vida HTTP en `/health` y `min_instance_count = 0`

#### Scenario: URL del back expuesta
- **WHEN** se ejecuta `terraform test` de `envs/dev`
- **THEN** existe la salida `back_url` con la URL del servicio

### Requirement: Publicación reproducible del back
Un script de `back/` SHALL construir la imagen del back con Docker local para `linux/amd64`, etiquetarla con la versión (por defecto `<X.Y.Z>-<sha>`: la `version` de `[project]` en `back/pyproject.toml` y los 7 primeros caracteres del commit de Git), subirla al repositorio del entorno y desplegarla en el servicio, sin modificar recursos si falla algún paso previo.

#### Scenario: Argumentos ausentes
- **WHEN** se ejecuta el script sin argumentos
- **THEN** termina con código distinto de 0 y muestra el uso, sin invocar `docker` ni `gcloud`

#### Scenario: Herramienta ausente
- **GIVEN** un `PATH` sin `docker` (o sin `gcloud`)
- **WHEN** se ejecuta el script con argumentos válidos
- **THEN** termina con código distinto de 0 y un mensaje que nombra la herramienta que falta

#### Scenario: Build fallido
- **GIVEN** un `docker build` que falla
- **WHEN** se ejecuta el script
- **THEN** termina con código distinto de 0 y no se ejecuta ni `docker push` ni `gcloud run`

#### Scenario: Publicación correcta
- **GIVEN** `docker` y `gcloud` disponibles, `project_id = "turnix-dev-example"`, `region = "europe-southwest1"` y la versión `3f2c1ab`
- **WHEN** se ejecuta el script
- **THEN** se ejecuta `docker build --platform linux/amd64 --build-arg APP_VERSION=3f2c1ab` sobre `back/` con la etiqueta `europe-southwest1-docker.pkg.dev/turnix-dev-example/turnix-dev-images/back:3f2c1ab`, después `docker push` de esa etiqueta y después `gcloud run services update turnix-dev-back --image <etiqueta> --region europe-southwest1 --project turnix-dev-example`

#### Scenario: Versión por defecto
- **GIVEN** `back/pyproject.toml` con `version = "0.3.0"`, el commit actual `3f2c1ab9e…` y el script ejecutado sin versión
- **WHEN** se ejecuta el script
- **THEN** la imagen se etiqueta `back:0.3.0-3f2c1ab` y se construye con `APP_VERSION=0.3.0-3f2c1ab`

#### Scenario: Circuito completo en dev
- **GIVEN** la infraestructura aplicada por el humano y la imagen publicada con el script
- **WHEN** se piden `/health` y `/api/v1/ping` a `back_url`
- **THEN** ambos responden `200` y `ping` devuelve la versión publicada
