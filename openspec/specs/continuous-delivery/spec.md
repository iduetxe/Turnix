# continuous-delivery Specification

## Purpose

Integrar y desplegar Turnix de forma automática y verificable: comprobar cada Pull Request y publicar desde `main` sin credenciales de larga duración ni builds sin verificar.

## Requirements

### Requirement: Comprobaciones del front en cada Pull Request
Toda Pull Request contra `develop` o `main` SHALL ejecutar las comprobaciones del front (`lint`, `typecheck`, tests unitarios, `build` y e2e con accesibilidad) y MUST NOT publicar nada.

#### Scenario: PR con el front en verde
- **GIVEN** una PR de `feature/5-front-deploy-pipeline` contra `develop` cuyo front pasa todas las comprobaciones
- **WHEN** se abre o se actualiza la PR
- **THEN** el check del front termina en éxito y no se invoca ningún despliegue

#### Scenario: PR con un test unitario roto
- **GIVEN** una PR contra `develop` en la que un test de `pnpm test` falla
- **WHEN** se ejecuta el check del front
- **THEN** el check termina en fallo indicando el paso de tests

#### Scenario: PR con violación de accesibilidad
- **GIVEN** una PR contra `develop` cuya página inicial tiene una violación detectada por axe a 375 px
- **WHEN** se ejecuta el check del front
- **THEN** el check termina en fallo en el paso de e2e

### Requirement: Validación de los propios workflows
Toda Pull Request contra `develop` o `main` SHALL validar los workflows de CI/CD (sintaxis, scripts embebidos y reglas estructurales de despliegue) y fallar si alguno es inválido.

#### Scenario: Workflow inválido
- **GIVEN** una PR que añade a un workflow una expresión `${{ }}` mal formada
- **WHEN** se ejecuta la validación de workflows
- **THEN** el check termina en fallo señalando el fichero y la línea

### Requirement: Despliegue automático del front desde main
Cada push a `main` SHALL desplegar el front en el site de Firebase Hosting de `dev` con `VITE_APP_ENV=dev`, usando el procedimiento de publicación de `front/`. Ninguna otra rama ni evento de PR MUST desplegar.

#### Scenario: Merge de una release en main
- **GIVEN** el site `turnix-dev-web` del proyecto de `dev` y un front en verde
- **WHEN** se mergea `release/0.1.0` en `main`
- **THEN** el pipeline publica el build en `turnix-dev-web` y el registro del job muestra `https://turnix-dev-web.web.app`

#### Scenario: Push a develop
- **WHEN** se mergea una feature en `develop`
- **THEN** no se ejecuta ningún despliegue

### Requirement: Las comprobaciones son puerta del despliegue
El pipeline de `main` SHALL ejecutar las mismas comprobaciones del front que las PR antes de publicar y MUST NOT publicar si alguna falla.

#### Scenario: Comprobaciones fallidas en main
- **GIVEN** un push a `main` cuyo `pnpm test` falla
- **WHEN** se ejecuta el pipeline
- **THEN** el job de despliegue no llega a ejecutarse y el site conserva la versión anterior

#### Scenario: Build fallido durante la publicación
- **GIVEN** un push a `main` cuyas comprobaciones pasan pero cuyo build dentro de la publicación falla
- **WHEN** se ejecuta el paso de publicación
- **THEN** el job termina en fallo sin invocar `firebase deploy`

### Requirement: Verificación tras publicar
Tras publicar, el pipeline SHALL comprobar que la URL del site responde HTTP 200 con un `<title>` que contiene `Turnix`, también en una ruta profunda, y marcar el despliegue como fallido si no.

#### Scenario: Publicación verificada
- **GIVEN** el front publicado en `turnix-dev-web`
- **WHEN** el pipeline pide `https://turnix-dev-web.web.app` y `https://turnix-dev-web.web.app/cualquier/ruta`
- **THEN** ambas responden 200 con `Turnix` en el `<title>` y el job termina en éxito

#### Scenario: Site que no responde
- **GIVEN** una publicación cuyo site devuelve 404 en la ruta raíz
- **WHEN** se ejecuta la verificación
- **THEN** el job termina en fallo indicando la URL y el código recibido

### Requirement: Un solo despliegue a la vez por entorno
El pipeline SHALL serializar los despliegues de un mismo componente a un mismo entorno: un despliegue en curso MUST NOT cancelarse ni solaparse con otro posterior del mismo componente. Los despliegues de componentes distintos (front y back) MAY ejecutarse en paralelo.

#### Scenario: Dos merges seguidos en main
- **GIVEN** un despliegue a `dev` en curso
- **WHEN** llega otro push a `main`
- **THEN** el segundo despliegue espera a que termine el primero y después se ejecuta

#### Scenario: Dos despliegues del back seguidos
- **GIVEN** un despliegue del back a `dev` en curso
- **WHEN** llega otro push a `main`
- **THEN** el segundo despliegue del back espera a que termine el primero, sin cancelarlo

#### Scenario: Front y back en paralelo
- **GIVEN** un push a `main`
- **WHEN** se ejecutan los pipelines del front y del back
- **THEN** ninguno espera al otro

### Requirement: Identidad de despliegue sin claves
El pipeline SHALL autenticarse en Google Cloud mediante federación de identidad OIDC, sin claves de service account ni secretos de larga duración. Solo `iduetxe/Turnix` en `refs/heads/main` MUST poder obtener credenciales.

#### Scenario: Despliegue desde main
- **GIVEN** un job del repositorio `iduetxe/Turnix` ejecutado sobre `refs/heads/main`
- **WHEN** solicita credenciales a Google Cloud
- **THEN** obtiene un token de corta duración de la service account de despliegue del front

#### Scenario: Despliegue del back desde main
- **GIVEN** un job de despliegue del back del repositorio `iduetxe/Turnix` ejecutado sobre `refs/heads/main`
- **WHEN** solicita credenciales a Google Cloud
- **THEN** obtiene un token de corta duración de la service account `turnix-dev-back-deploy`

#### Scenario: Intento desde otra rama
- **GIVEN** un job de `iduetxe/Turnix` ejecutado sobre `refs/heads/feature/5-front-deploy-pipeline`
- **WHEN** solicita credenciales a Google Cloud
- **THEN** la federación rechaza el token y el job no obtiene credenciales

#### Scenario: Intento desde otro repositorio
- **GIVEN** un job de un fork o de otro repositorio en `refs/heads/main`
- **WHEN** solicita credenciales a Google Cloud
- **THEN** la federación rechaza el token

#### Scenario: Sin claves en el repositorio
- **WHEN** se revisan los workflows y la configuración de Terraform
- **THEN** no existe ninguna clave de service account ni secreto de credenciales de Google Cloud

### Requirement: Permisos mínimos de la service account de despliegue
La service account de despliegue del front SHALL tener solo los roles necesarios para publicar en Firebase Hosting y MUST NOT tener roles primitivos (`owner`, `editor`, `viewer`).

#### Scenario: Roles de la service account
- **GIVEN** `envs/dev` con `project_id = "turnix-dev-example"`
- **WHEN** se genera el plan
- **THEN** la service account `turnix-dev-front-deploy` recibe únicamente `roles/firebasehosting.admin` y `roles/serviceusage.serviceUsageConsumer`, y ningún rol primitivo

### Requirement: Configuración del entorno fuera del código
Los identificadores del entorno de despliegue (proyecto, site, proveedor de identidad, service account, URL del API del back y configuración web de Firebase Auth) SHALL leerse de variables del entorno `dev` de GitHub y MUST NOT estar codificados en los workflows.

#### Scenario: Variable ausente
- **GIVEN** el entorno `dev` de GitHub sin la variable del proyecto
- **WHEN** se ejecuta el job de despliegue
- **THEN** el job termina en fallo antes de autenticarse indicando la variable que falta

#### Scenario: URL del API ausente
- **GIVEN** el entorno `dev` de GitHub sin la variable `BACK_API_URL`
- **WHEN** se ejecuta el job de despliegue del front
- **THEN** el job termina en fallo antes de autenticarse indicando `BACK_API_URL`

#### Scenario: URL del API pasada al build
- **GIVEN** el entorno `dev` de GitHub con `BACK_API_URL=https://turnix-dev-back-abc123-no.a.run.app`
- **WHEN** se ejecuta el paso de publicación del front
- **THEN** `front/scripts/deploy.sh` se ejecuta con `VITE_API_BASE_URL` igual a ese valor

#### Scenario: Configuración de Firebase ausente
- **GIVEN** el entorno `dev` de GitHub sin la variable `FIREBASE_API_KEY` o sin `FIREBASE_AUTH_DOMAIN`
- **WHEN** se ejecuta el job de despliegue del front
- **THEN** el job termina en fallo antes de autenticarse indicando la variable que falta

#### Scenario: Configuración de Firebase pasada al build
- **GIVEN** el entorno `dev` de GitHub con `GCP_PROJECT_ID=turnix-dev-example`, `FIREBASE_API_KEY=AIzaEjemploFicticio` y `FIREBASE_AUTH_DOMAIN=turnix-dev-example.firebaseapp.com`
- **WHEN** se ejecuta el paso de publicación del front
- **THEN** `front/scripts/deploy.sh` se ejecuta con `VITE_FIREBASE_API_KEY=AIzaEjemploFicticio`, `VITE_FIREBASE_AUTH_DOMAIN=turnix-dev-example.firebaseapp.com` y `VITE_FIREBASE_PROJECT_ID=turnix-dev-example`

### Requirement: Comprobaciones del back en cada Pull Request
Toda Pull Request contra `develop` o `main` SHALL ejecutar las comprobaciones del back (`ruff check`, `ruff format --check`, `mypy --strict`, `pytest` y la comprobación de que `docs/contracts/openapi.yaml` coincide con el generado) y MUST NOT publicar nada.

#### Scenario: PR con el back en verde
- **GIVEN** una PR contra `develop` cuyo back pasa lint, tipos, tests y la comprobación del contrato
- **WHEN** se abre o se actualiza la PR
- **THEN** el check del back termina en éxito y no se invoca ningún despliegue

#### Scenario: PR con el contrato desactualizado
- **GIVEN** una PR contra `develop` que modifica la respuesta de `/api/v1/ping` sin regenerar `docs/contracts/openapi.yaml` (p. ej. commit hecho sin el hook activo)
- **WHEN** se ejecuta el check del back
- **THEN** el check termina en fallo en el paso de comprobación del contrato

#### Scenario: PR con un test del back roto
- **GIVEN** una PR contra `develop` en la que un test de `uv run pytest` falla
- **WHEN** se ejecuta el check del back
- **THEN** el check termina en fallo indicando el paso de tests

### Requirement: Despliegue automático del back desde main
Cada push a `main` SHALL desplegar el back en el servicio Cloud Run `turnix-dev-back` del entorno `dev`, usando el procedimiento de publicación de `back/`. Ninguna otra rama ni evento de PR MUST desplegar el back. El despliegue del back MUST NOT depender del despliegue del front.

#### Scenario: Merge de una release en main
- **GIVEN** el servicio `turnix-dev-back` del proyecto de `dev`, un back en verde y `back/pyproject.toml` con `version = "0.3.0"`
- **WHEN** se mergea `release/0.3.0` en `main` con el commit `3f2c1ab…`
- **THEN** el pipeline del back construye y sube `europe-southwest1-docker.pkg.dev/<proyecto>/turnix-dev-images/back:0.3.0-3f2c1ab` y la despliega en `turnix-dev-back`

#### Scenario: Push a develop
- **WHEN** se mergea una feature en `develop`
- **THEN** no se ejecuta ningún despliegue del back

#### Scenario: Lanzamiento manual desde main
- **WHEN** se lanza el workflow del back con `workflow_dispatch` sobre `main`
- **THEN** se ejecutan las comprobaciones y, si pasan, el despliegue del back

#### Scenario: Front y back independientes
- **GIVEN** un push a `main` cuyo despliegue del front falla
- **WHEN** las comprobaciones del back pasan
- **THEN** el back se despliega igualmente y su resultado no depende del del front

### Requirement: Las comprobaciones del back son puerta de su despliegue
El pipeline del back en `main` SHALL ejecutar las mismas comprobaciones del back que las PR (`ruff check`, `ruff format --check`, `mypy --strict`, `pytest` y contrato OpenAPI al día) antes de publicar y MUST NOT construir ni publicar la imagen si alguna falla.

#### Scenario: Tests del back fallidos en main
- **GIVEN** un push a `main` cuyo `uv run pytest` falla
- **WHEN** se ejecuta el pipeline del back
- **THEN** el job de despliegue no llega a ejecutarse y `turnix-dev-back` conserva la revisión anterior

#### Scenario: Build de la imagen fallido
- **GIVEN** un push a `main` cuyas comprobaciones pasan pero cuyo `docker build` falla
- **WHEN** se ejecuta el paso de publicación
- **THEN** el job termina en fallo sin `docker push` ni `gcloud run services update`

### Requirement: Versión publicada del back
La imagen del back publicada por el pipeline SHALL etiquetarse, y su `APP_VERSION` fijarse, con `<X.Y.Z>-<sha>`, donde `X.Y.Z` es la `version` de la sección `[project]` de `back/pyproject.toml` y `<sha>` los 7 primeros caracteres del commit desplegado.

#### Scenario: Versión de una release
- **GIVEN** `back/pyproject.toml` con `version = "0.3.0"` y el commit `3f2c1ab9e…`
- **WHEN** se calcula la versión a publicar
- **THEN** la versión es `0.3.0-3f2c1ab`

#### Scenario: Hotfix sin subir la versión
- **GIVEN** dos commits `3f2c1ab…` y `9d0e4f2…` en `main` con `version = "0.3.0"`
- **WHEN** se despliegan uno tras otro
- **THEN** se publican dos imágenes distintas, `back:0.3.0-3f2c1ab` y `back:0.3.0-9d0e4f2`

#### Scenario: Versión ausente en pyproject
- **GIVEN** un `back/pyproject.toml` sin `version` en `[project]`
- **WHEN** se calcula la versión a publicar
- **THEN** el cálculo termina en fallo con un mensaje que nombra `back/pyproject.toml` y no se construye ninguna imagen

### Requirement: Verificación del back tras publicar
Tras publicar, el pipeline SHALL comprobar en `BACK_API_URL` que `/health` responde HTTP 200 y que `/api/v1/ping` responde HTTP 200 con `version` igual a la versión publicada, con reintentos acotados, y marcar el despliegue como fallido si no.

#### Scenario: Publicación verificada
- **GIVEN** el back publicado con la versión `0.3.0-3f2c1ab` en `https://turnix-dev-back-abc123-no.a.run.app`
- **WHEN** el pipeline pide `/health` y `/api/v1/ping`
- **THEN** ambos responden 200, `ping` devuelve `"version": "0.3.0-3f2c1ab"` y el job termina en éxito

#### Scenario: Versión servida distinta
- **GIVEN** un servicio que sigue sirviendo la versión `0.2.0-8ea0e2a` tras agotar los reintentos
- **WHEN** se verifica la publicación de `0.3.0-3f2c1ab`
- **THEN** el job termina en fallo indicando la versión esperada y la recibida

#### Scenario: Health que no responde
- **GIVEN** un servicio cuyo `/health` devuelve 503 tras agotar los reintentos
- **WHEN** se ejecuta la verificación
- **THEN** el job termina en fallo indicando la URL y el código recibido

### Requirement: Permisos mínimos de la service account de despliegue del back
El pipeline del back SHALL usar una service account propia, distinta de la del front, con roles solo a nivel de recurso para subir imágenes, actualizar el servicio del back y actuar como su SA de ejecución, y MUST NOT tener roles de proyecto ni primitivos.

#### Scenario: Roles de la service account del back
- **GIVEN** `envs/dev` con `project_id = "turnix-dev-example"`
- **WHEN** se genera el plan
- **THEN** la service account `turnix-dev-back-deploy` recibe únicamente `roles/artifactregistry.writer` sobre el repositorio `turnix-dev-images`, `roles/run.developer` sobre el servicio `turnix-dev-back` y `roles/iam.serviceAccountUser` sobre la service account `turnix-dev-back`
- **AND** no recibe ningún `google_project_iam_member` ni rol `roles/owner`, `roles/editor` o `roles/viewer`

#### Scenario: La SA del front no puede desplegar el back
- **WHEN** se genera el plan de `envs/dev`
- **THEN** `turnix-dev-front-deploy` no recibe ningún rol sobre Artifact Registry, Cloud Run ni la SA `turnix-dev-back`

### Requirement: Configuración del entorno del back fuera del código
Los identificadores que usa el despliegue del back (proyecto, región, proveedor de identidad, service account de despliegue del back y URL del back) SHALL leerse de variables del entorno `dev` de GitHub y MUST NOT estar codificados en el workflow.

#### Scenario: Variable del back ausente
- **GIVEN** el entorno `dev` de GitHub sin la variable `GCP_BACK_DEPLOY_SERVICE_ACCOUNT`
- **WHEN** se ejecuta el job de despliegue del back
- **THEN** el job termina en fallo antes de autenticarse indicando `GCP_BACK_DEPLOY_SERVICE_ACCOUNT`

#### Scenario: Región ausente
- **GIVEN** el entorno `dev` de GitHub sin la variable `GCP_REGION`
- **WHEN** se ejecuta el job de despliegue del back
- **THEN** el job termina en fallo antes de autenticarse indicando `GCP_REGION`
