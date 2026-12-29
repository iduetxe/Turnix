# Proposal

Issue: [#5 — Pipeline de despliegue del front](https://github.com/iduetxe/Turnix/issues/5)

## Why

Hoy el front solo se publica a mano con `front/scripts/deploy.sh` desde el portátil de una persona con credenciales de usuario (cambio `gcp-static-deploy`, issue #1). La issue #5 pide que **al mergear en `main` se despliegue todo**, empezando por el front: un despliegue reproducible, sin credenciales personales ni claves de larga duración, y que nunca publique un build que no pase las comprobaciones de calidad.

Cubre la base de despliegue de PRD §6 (aplicación web accesible) y la capa *Frontend web — Firebase Hosting* de `docs/architecture.md` §2 y §5. Añade a la arquitectura una pieza nueva (CI/CD con GitHub Actions y Workload Identity Federation), que se documenta con un ADR.

## What Changes

- **CI en Pull Requests**: workflow de GitHub Actions que, en cada PR contra `develop` o `main`, ejecuta las comprobaciones del front (`lint`, `typecheck`, `test`, `build` y e2e con accesibilidad) y valida los propios workflows.
- **Despliegue continuo desde `main`**: workflow que, en cada push a `main` (merge de `release/*` o `hotfix/*`), repite las comprobaciones del front y, solo si pasan, publica el front en el site de Firebase Hosting de **`dev`** reutilizando `front/scripts/deploy.sh`, y comprueba que la URL publicada responde. No hay despliegues concurrentes al mismo entorno.
- **Identidad de despliegue sin claves (`arch/`)**: nuevo módulo de Terraform con un *Workload Identity Pool* y un proveedor OIDC de GitHub restringido al repositorio `iduetxe/Turnix` y a la rama `main`, y una service account de despliegue del front con permisos mínimos sobre Firebase Hosting. Se instancia en `envs/dev`. El bootstrap habilita las APIs que necesita (IAM, IAM Credentials, STS).
- **Responsabilidad sobre `.github/`**: el agente de `arch/` pasa a ser responsable de `.github/workflows/` (CI/CD como infraestructura). Se refleja en `AGENTS.md` raíz y en `arch/AGENTS.md`.
- **Documentación (`docs/`)**: ADR del CI/CD con WIF, actualización de `docs/architecture.md` y sección del pipeline en `docs/guides/deploy-dev.md` (configuración de variables del entorno `dev` en GitHub, primer despliegue, diagnóstico y vuelta atrás).

Decisiones tomadas con el humano: `main` despliega en **`dev`** (no existe `prod`; cuando exista, `main` pasará a apuntar a `prod` en otro cambio); autenticación con **Workload Identity Federation**; el agente de `arch/` escribe `.github/`; CI en PRs + comprobaciones como puerta antes de desplegar en `main`.

Fuera de alcance: entorno `prod`; despliegue de `back`, `solver` e infraestructura (`terraform apply` desde CI); dominios propios; canales de *preview* de Firebase por PR; configuración de protección de ramas y reglas del entorno de GitHub (la hace el humano; la guía la recomienda). `terraform apply` del bootstrap y de `envs/dev` los ejecuta el humano.

No modifica ningún contrato de `docs/contracts/`.

## Capabilities

### New Capabilities
- `continuous-delivery`: integración continua en PRs y despliegue automático y verificado desde `main`, con identidad de despliegue sin claves. Nace con el front; `back` y `solver` añadirán sus requisitos aquí.

### Modified Capabilities
<!-- Ninguna: `web-hosting` sigue en el cambio en curso `gcp-static-deploy` (sin archivar) y su comportamiento no cambia; el pipeline reutiliza su procedimiento de publicación. -->

## Impact

- Carpetas: `arch/` (módulo `ci-identity`, `envs/dev`, `bootstrap`, `.github/workflows/` y `.github/tests/`), `docs/` (ADR, arquitectura, guía) y `AGENTS.md` raíz (lo actualiza el orquestador). `front/` no cambia: se reutilizan su script de publicación y sus comandos. No afecta a `back/` ni `solver/`.
- Sin impacto en el aislamiento multi-tenant: no se tocan datos de ningún Servicio.
- Herramientas nuevas: `actionlint` (lint de workflows) y PyYAML para el test estructural de los workflows; justificadas en `design.md`.
- Recursos reales nuevos en GCP (`dev`) solo tras `terraform apply` con aprobación del humano. El humano crea el entorno `dev` en GitHub y sus variables (identificadores, no secretos).
- El primer despliegue automático ocurrirá en el siguiente merge a `main`, no al mergear esta PR en `develop`.
