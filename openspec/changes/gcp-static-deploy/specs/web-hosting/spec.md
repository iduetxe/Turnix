# Spec Delta

## Purpose

Aprovisionar Firebase Hosting en cada entorno de Turnix y publicar contenido estático de forma reproducible y verificable, como base del despliegue del front.

## ADDED Requirements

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

### Requirement: Página estática de prueba publicable
El repositorio SHALL incluir una página estática de prueba y un procedimiento de publicación que la despliegue en el site de Firebase Hosting del entorno indicado, sin datos personales, clínicos ni secretos.

#### Scenario: Publicación correcta
- **GIVEN** la infraestructura de `dev` aplicada y el site `turnix-dev-web` existente
- **WHEN** se ejecuta el script de publicación con el proyecto y el site de `dev`
- **THEN** `https://turnix-dev-web.web.app` responde HTTP 200 con un HTML que contiene el texto `Turnix` y el entorno `dev`

#### Scenario: Parámetros ausentes
- **WHEN** se ejecuta el script de publicación sin indicar proyecto o site
- **THEN** el script termina con código distinto de 0, muestra cómo usarlo y no invoca ningún despliegue

#### Scenario: Herramienta no disponible
- **WHEN** se ejecuta el script de publicación y la CLI de Firebase no está instalada
- **THEN** el script termina con código distinto de 0 indicando que falta la CLI de Firebase

### Requirement: Calidad y seguridad de la infraestructura
Todo el código de `arch/` de este cambio SHALL pasar `terraform fmt -check`, `terraform validate`, `tflint`, `terraform test` y `checkov` sin hallazgos sin justificar.

#### Scenario: Verificación en verde
- **WHEN** se ejecutan los comandos de verificación de `arch/AGENTS.md` sobre `bootstrap`, `modules/hosting` y `envs/dev`
- **THEN** todos terminan con éxito y cualquier regla de checkov omitida lleva su justificación en el código

### Requirement: Procedimiento de despliegue documentado
La documentación SHALL describir el procedimiento completo para `dev`: requisitos previos, bootstrap, plan y apply de `envs/dev`, publicación de la página de prueba, comprobación y vuelta atrás.

#### Scenario: Guía reproducible
- **GIVEN** una persona con acceso al proyecto GCP de `dev` y las herramientas instaladas
- **WHEN** sigue `docs/guides/deploy-dev.md` paso a paso
- **THEN** obtiene la página de prueba servida en la URL del site sin pasos no documentados
