# web-hosting Specification

## Purpose

Aprovisionar Firebase Hosting en cada entorno de Turnix y publicar el front de forma reproducible y verificable.

## Requirements

### Requirement: Firebase sobre el proyecto GCP existente
El entorno `dev` SHALL activar Firebase sobre un proyecto GCP ya existente cuyo ID recibe como variable, sin crear proyectos, organizaciones ni cuentas de facturación.

#### Scenario: Plan de dev con Firebase
- **GIVEN** `envs/dev` con `project_id = "turnix-dev-example"`
- **WHEN** se genera el plan
- **THEN** el plan activa Firebase en `turnix-dev-example` y no contiene ningún recurso de creación de proyecto ni de facturación

#### Scenario: Falta el ID del proyecto
- **WHEN** se genera el plan de `envs/dev` sin valor para `project_id`
- **THEN** Terraform falla indicando que la variable `project_id` es obligatoria

#### Scenario: Firebase ya activo en el proyecto
- **GIVEN** `envs/dev` con `project_id = "turnix-dev-example"` y Firebase ya activado previamente en ese proyecto
- **WHEN** se genera el plan
- **THEN** el plan importa el proyecto Firebase existente en lugar de crearlo y no contiene ninguna destrucción ni reemplazo

### Requirement: Site de Firebase Hosting por entorno
El módulo de hosting SHALL crear un site de Firebase Hosting con el identificador recibido y exponer como salidas el identificador del site y su URL por defecto. El módulo MUST NOT contener valores de entorno codificados.

#### Scenario: Site de dev
- **GIVEN** el módulo con `project_id = "turnix-dev-example"` y `site_id = "turnix-dev-web"`
- **WHEN** se genera el plan
- **THEN** el plan crea el site `turnix-dev-web` y las salidas `site_id` y `default_url` quedan definidas

#### Scenario: Identificador de site inválido
- **WHEN** el módulo recibe `site_id = "Turnix_Dev"`
- **THEN** la validación de variables falla indicando que el identificador solo admite minúsculas, dígitos y guiones

### Requirement: Estado remoto de dev
`envs/dev` SHALL guardar su estado en el bucket GCS del bootstrap, con el nombre del bucket proporcionado fuera del código versionado.

#### Scenario: Inicialización con backend remoto
- **GIVEN** un `backend.hcl` local con `bucket = "turnix-dev-tfstate"`
- **WHEN** se ejecuta `terraform init -backend-config=backend.hcl` en `envs/dev`
- **THEN** Terraform usa el backend `gcs` con ese bucket y el prefijo `envs/dev`

### Requirement: Publicación del front en el site del entorno
El repositorio SHALL incluir un procedimiento que construya la aplicación de `front/` y la publique en el site de Firebase Hosting del entorno indicado, sirviendo la SPA en cualquier ruta, sin secretos en el contenido publicado. El procedimiento MUST exigir la URL del API del back y la configuración web de Firebase Auth antes de construir.

#### Scenario: Publicación correcta
- **GIVEN** la infraestructura de `dev` aplicada y el site `turnix-dev-web` existente
- **WHEN** se ejecuta el script de publicación de `front/` con el proyecto y el site de `dev`
- **THEN** `https://turnix-dev-web.web.app` responde HTTP 200 con un HTML cuyo `<title>` contiene `Turnix`

#### Scenario: Ruta profunda de la SPA
- **GIVEN** el front publicado en `turnix-dev-web`
- **WHEN** se pide `https://turnix-dev-web.web.app/cualquier/ruta`
- **THEN** la respuesta es HTTP 200 con el mismo documento de la aplicación

#### Scenario: Parámetros ausentes
- **WHEN** se ejecuta el script de publicación sin indicar proyecto o site
- **THEN** el script termina con código distinto de 0, muestra cómo usarlo y no construye ni despliega nada

#### Scenario: Herramienta no disponible
- **WHEN** se ejecuta el script de publicación y la CLI de Firebase no está instalada
- **THEN** el script termina con código distinto de 0 indicando que falta la CLI de Firebase

#### Scenario: Build fallido
- **WHEN** el build de `front/` falla durante la publicación
- **THEN** el script termina con código distinto de 0 y no invoca ningún despliegue

#### Scenario: Configuración de Firebase ausente
- **WHEN** se ejecuta el script de publicación con proyecto, site y `VITE_API_BASE_URL`, pero sin `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` o `VITE_FIREBASE_PROJECT_ID`
- **THEN** el script termina con código distinto de 0 indicando la variable que falta, y no construye ni despliega nada

### Requirement: Calidad y seguridad de la infraestructura
Todo el código de `arch/` de este cambio SHALL pasar `terraform fmt -check`, `terraform validate`, `tflint`, `terraform test` y `checkov` sin hallazgos sin justificar.

#### Scenario: Verificación en verde
- **WHEN** se ejecutan los comandos de verificación de `arch/AGENTS.md` sobre `bootstrap`, `modules/hosting` y `envs/dev`
- **THEN** todos terminan con éxito y cualquier regla de checkov omitida lleva su justificación en el código

### Requirement: Procedimiento de despliegue documentado
La documentación SHALL describir el procedimiento completo para `dev`: requisitos previos, bootstrap, plan y apply de `envs/dev`, publicación del front, comprobación y vuelta atrás.

#### Scenario: Guía reproducible
- **GIVEN** una persona con acceso al proyecto GCP de `dev` y las herramientas instaladas
- **WHEN** sigue `docs/guides/deploy-dev.md` paso a paso
- **THEN** obtiene el front servido en la URL del site sin pasos no documentados
