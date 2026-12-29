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
El pipeline SHALL serializar los despliegues a un mismo entorno: un despliegue en curso MUST NOT cancelarse ni solaparse con otro posterior.

#### Scenario: Dos merges seguidos en main
- **GIVEN** un despliegue a `dev` en curso
- **WHEN** llega otro push a `main`
- **THEN** el segundo despliegue espera a que termine el primero y después se ejecuta

### Requirement: Identidad de despliegue sin claves
El pipeline SHALL autenticarse en Google Cloud mediante federación de identidad OIDC, sin claves de service account ni secretos de larga duración. Solo `iduetxe/Turnix` en `refs/heads/main` MUST poder obtener credenciales.

#### Scenario: Despliegue desde main
- **GIVEN** un job del repositorio `iduetxe/Turnix` ejecutado sobre `refs/heads/main`
- **WHEN** solicita credenciales a Google Cloud
- **THEN** obtiene un token de corta duración de la service account de despliegue del front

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
Los identificadores del entorno de despliegue (proyecto, site, proveedor de identidad, service account y URL del API del back) SHALL leerse de variables del entorno `dev` de GitHub y MUST NOT estar codificados en los workflows.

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
