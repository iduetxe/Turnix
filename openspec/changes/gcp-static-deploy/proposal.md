# Proposal

Issue: [#1 — Deploy new arch in Google Console](https://github.com/iduetxe/Turnix/issues/1)

## Why

Todavía no existe infraestructura como código en `arch/` ni se ha comprobado el despliegue en Google Cloud. Antes de desplegar `front`, `back` y `solver` conviene validar de punta a punta el proceso (estado remoto de Terraform, APIs, Firebase Hosting y publicación de contenido) publicando en el proyecto GCP de `dev` un primer esqueleto de la aplicación web (`front/`, React), que fija desde el principio cómo se construye y se despliega el front.

Cubre la base de despliegue de PRD §6 (aplicación web accesible) y la capa *Frontend web — Firebase Hosting* de `docs/architecture.md` §2 y §5 (entornos, región UE).

## What Changes

- **`arch/bootstrap/`**: raíz de Terraform que se aplica una sola vez, a mano, con estado local: bucket GCS del estado remoto de `dev` (versionado, acceso uniforme, sin acceso público, ubicación UE) y habilitación de las APIs base necesarias para este cambio.
- **`arch/modules/hosting/`**: módulo reutilizable que añade Firebase al proyecto GCP existente y crea un site de Firebase Hosting. Sin valores de entorno.
- **`arch/envs/dev/`**: raíz de Terraform de `dev` con backend remoto en el bucket del bootstrap que instancia el módulo `hosting`.
- **`front/`**: esqueleto mínimo de la SPA (Vite + React 18 + TypeScript strict + Tailwind + react-i18next) con una página inicial "Turnix" que muestra el entorno, tests unitarios (Vitest + Testing Library) y e2e con accesibilidad (Playwright + axe), `firebase.json` de Hosting (rewrite de SPA) y un script que construye y publica la app con `firebase deploy` en el site creado por Terraform.
- **Retirada de `arch/smoke/`**: la página estática de prueba y su script, usados para validar la infraestructura, se eliminan; el único camino de publicación es el de `front/`.
- **Tests de infraestructura**: `terraform test` con proveedores simulados para `bootstrap` y `hosting`, además de `fmt`, `validate`, `tflint` y `checkov`.
- **`docs/guides/deploy-dev.md`**: guía de operación con el procedimiento completo (bootstrap → plan/apply de `dev` → publicación → comprobación).

Fuera de alcance: entorno `prod`, Cloud Run (`back`, `solver`), Cloud SQL, Cloud Tasks, Secret Manager, Artifact Registry, Identity Platform, red/VPC, monitorización, dominios propios y CI/CD. La creación del proyecto GCP, la organización y la facturación quedan fuera de Terraform (el proyecto ya existe y se recibe su ID). En `front/` quedan fuera router, Firebase Auth, cliente de API (aún no existe `docs/contracts/openapi.yaml`) y cualquier funcionalidad del PRD: solo el esqueleto publicable. El despliegue es manual (sin CI/CD).

No modifica ningún contrato de `docs/contracts/`.

## Capabilities

### New Capabilities
- `infrastructure-bootstrap`: preparación única de un entorno GCP para Terraform (estado remoto seguro y APIs base).
- `web-hosting`: aprovisionamiento de Firebase Hosting por entorno y publicación verificable del front.
- `web-app-shell`: esqueleto de la aplicación web (página inicial, idioma, accesibilidad y configuración pública) sobre el que se construirán las funcionalidades.

### Modified Capabilities
<!-- Ninguna: no existen specs previas. -->

## Impact

- Carpetas afectadas: `arch/` (Terraform y retirada de `arch/smoke/`), `front/` (esqueleto y publicación) y `docs/` (guía de despliegue). No afecta a `back/` ni `solver/`.
- Sin impacto en el aislamiento multi-tenant: no se tocan datos de ningún Servicio.
- Herramientas necesarias en local: Terraform ≥ 1.9, tflint, checkov (ya disponible), Firebase CLI, gcloud autenticado (ADC), Node 22 con pnpm (vía `corepack`) y navegadores de Playwright. Dependencias de `front/` justificadas en `design.md` (D8).
- Recursos reales en el proyecto GCP de `dev` solo tras `terraform apply` con aprobación explícita del humano.
