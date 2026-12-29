# Proposal

Issue: [#1 — Deploy new arch in Google Console](https://github.com/iduetxe/Turnix/issues/1)

## Why

Todavía no existe infraestructura como código en `arch/` ni se ha comprobado el despliegue en Google Cloud. Antes de desplegar `front`, `back` y `solver` conviene validar de punta a punta el proceso (estado remoto de Terraform, APIs, Firebase Hosting y publicación de contenido) con una página estática mínima en el proyecto GCP de `dev`.

Cubre la base de despliegue de PRD §6 (aplicación web accesible) y la capa *Frontend web — Firebase Hosting* de `docs/architecture.md` §2 y §5 (entornos, región UE).

## What Changes

- **`arch/bootstrap/`**: raíz de Terraform que se aplica una sola vez, a mano, con estado local: bucket GCS del estado remoto de `dev` (versionado, acceso uniforme, sin acceso público, ubicación UE) y habilitación de las APIs base necesarias para este cambio.
- **`arch/modules/hosting/`**: módulo reutilizable que añade Firebase al proyecto GCP existente y crea un site de Firebase Hosting. Sin valores de entorno.
- **`arch/envs/dev/`**: raíz de Terraform de `dev` con backend remoto en el bucket del bootstrap que instancia el módulo `hosting`.
- **`arch/smoke/`**: página estática de prueba (`index.html`) y configuración de Firebase Hosting, más un script que la publica con `firebase deploy` en el site creado por Terraform.
- **Tests de infraestructura**: `terraform test` con proveedores simulados para `bootstrap` y `hosting`, además de `fmt`, `validate`, `tflint` y `checkov`.
- **`docs/guides/deploy-dev.md`**: guía de operación con el procedimiento completo (bootstrap → plan/apply de `dev` → publicación → comprobación).

Fuera de alcance: entorno `prod`, Cloud Run (`back`, `solver`), Cloud SQL, Cloud Tasks, Secret Manager, Artifact Registry, Identity Platform, red/VPC, monitorización, dominios propios y CI/CD. La creación del proyecto GCP, la organización y la facturación quedan fuera de Terraform (el proyecto ya existe y se recibe su ID). La página de prueba no es el `front`: se sustituirá cuando el `front` tenga su propio despliegue.

No modifica ningún contrato de `docs/contracts/`.

## Capabilities

### New Capabilities
- `infrastructure-bootstrap`: preparación única de un entorno GCP para Terraform (estado remoto seguro y APIs base).
- `web-hosting`: aprovisionamiento de Firebase Hosting por entorno y publicación verificable de contenido estático.

### Modified Capabilities
<!-- Ninguna: no existen specs previas. -->

## Impact

- Carpetas afectadas: `arch/` (Terraform, página de prueba, script) y `docs/` (guía de despliegue). No afecta a `back/`, `solver/` ni `front/`.
- Sin impacto en el aislamiento multi-tenant: no se tocan datos de ningún Servicio.
- Herramientas necesarias en local: Terraform ≥ 1.9, tflint, checkov (ya disponible), Firebase CLI y gcloud autenticado (ADC). Ver `design.md`.
- Recursos reales en el proyecto GCP de `dev` solo tras `terraform apply` con aprobación explícita del humano.
