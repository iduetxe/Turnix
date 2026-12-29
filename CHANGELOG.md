# Changelog

Todos los cambios relevantes de Turnix se documentan en este fichero.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [versionado semántico](https://semver.org/lang/es/). Cada versión se publica en `main` con el tag `vX.Y.Z` (GitFlow, ver [`AGENTS.md`](AGENTS.md)).

## [0.1.0] - 2026-12-29

Primera versión: base de despliegue en Google Cloud y esqueleto publicable del front, con despliegue continuo desde `main`.

### Añadido

- **Harness del monorepo** (#2): `AGENTS.md` por carpeta, flujo GitHub Project → OpenSpec → GitFlow, hooks de Git (`.githooks/`) y skills de trabajo.
- **Infraestructura en GCP para `dev`** (#1, cambio `gcp-static-deploy`):
  - `arch/bootstrap/`: bucket GCS del estado remoto de Terraform y APIs base.
  - `arch/modules/hosting/` y `arch/envs/dev/`: Firebase sobre el proyecto existente y site de Firebase Hosting.
  - Tests de Terraform con proveedores simulados, `tflint` y `checkov`.
- **Esqueleto del front** (#1): SPA con Vite, React 18, TypeScript estricto, Tailwind y react-i18next; página inicial en español con el entorno; tests unitarios, e2e y de accesibilidad (axe a 375 y 1280 px); publicación en Firebase Hosting con `front/scripts/deploy.sh`.
- **Despliegue continuo del front** (#5, cambio `front-deploy-pipeline`):
  - CI en cada PR contra `develop` y `main`: comprobaciones del front y validación de los workflows.
  - Cada push a `main` repite las comprobaciones y, si pasan, publica el front en el site de `dev` y verifica la URL. Los despliegues no se solapan.
  - Identidad de despliegue sin claves con Workload Identity Federation, limitada a este repositorio y a `refs/heads/main` (`arch/modules/ci-identity/`); service account con permisos mínimos sobre Firebase Hosting.
- **Documentación**: arquitectura, [ADR 0001](docs/adr/0001-ci-cd-github-actions-wif.md) (CI/CD con GitHub Actions y WIF) y guía de despliegue de `dev` ([`docs/guides/deploy-dev.md`](docs/guides/deploy-dev.md)).
- **Especificaciones consolidadas** en `openspec/specs/`: `infrastructure-bootstrap`, `web-hosting`, `web-app-shell` y `continuous-delivery`.

[0.1.0]: https://github.com/iduetxe/Turnix/releases/tag/v0.1.0
