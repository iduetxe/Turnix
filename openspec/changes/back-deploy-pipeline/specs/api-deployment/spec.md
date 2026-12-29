# Spec Delta

## MODIFIED Requirements

### Requirement: Publicación reproducible del back
Un script de `arch/` SHALL construir la imagen del back con Docker local para `linux/amd64`, etiquetarla con la versión (por defecto `<X.Y.Z>-<sha>`: la `version` de `[project]` en `back/pyproject.toml` y los 7 primeros caracteres del commit de Git), subirla al repositorio del entorno y desplegarla en el servicio, sin modificar recursos si falla algún paso previo.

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
