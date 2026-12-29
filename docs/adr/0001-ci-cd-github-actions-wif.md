# ADR 0001 — CI/CD con GitHub Actions y Workload Identity Federation

## Estado

Aceptado (diciembre 2026). Cambio de OpenSpec `front-deploy-pipeline` (issue #5).

## Contexto

- Hasta ahora el front solo se publica a mano con `front/scripts/deploy.sh <project_id> <site_id> [app_env]`, desde el equipo de una persona y con sus credenciales de usuario (ver [guía de despliegue en `dev`](../guides/deploy-dev.md)).
- La issue #5 pide que **al mergear en `main` se despliegue todo**, empezando por el front: un despliegue reproducible, sin credenciales personales ni claves de larga duración, que nunca publique un build que no pase las comprobaciones de calidad.
- El código vive en GitHub (`iduetxe/Turnix`) y la infraestructura en Google Cloud, gestionada con Terraform desde `arch/` ([arquitectura](../architecture.md)).
- Todavía no existe el entorno `prod`: solo hay `dev`.

## Decisión

1. **GitHub Actions** como sistema de CI/CD, con tres workflows y uno de ellos reutilizable:
   - `.github/workflows/front-checks.yml` (`workflow_call`): única definición de las comprobaciones del front (`pnpm install --frozen-lockfile`, `lint`, `typecheck`, `test`, `build` y e2e con accesibilidad en Chromium).
   - `.github/workflows/ci.yml` (`pull_request` contra `develop` y `main`): job `front` (llama a `front-checks.yml`) y job `workflows` (valida los propios workflows con `actionlint` y tests estructurales). Solo permisos de lectura; no despliega nada.
   - `.github/workflows/deploy-front.yml` (`push` a `main` y `workflow_dispatch`): job `checks` (llama a `front-checks.yml`) y, solo si pasa, job `deploy` en el entorno `dev` de GitHub, que publica con `front/scripts/deploy.sh` y verifica que la URL publicada responde. Los despliegues al mismo entorno se serializan sin cancelar el que está en curso.
   - Sin filtros `paths`: en `main` se despliega todo y los checks requeridos no quedan pendientes en PRs que no tocan esas rutas.
2. **Workload Identity Federation (WIF)** para autenticarse en Google Cloud, definida en Terraform en el módulo `arch/modules/ci-identity/` e instanciada en `envs/dev`:
   - Un *Workload Identity Pool* `turnix-<env>-github` con un proveedor OIDC `github` (issuer `https://token.actions.githubusercontent.com`).
   - Condición de atributos que solo admite tokens del repositorio identificado por su **id numérico** (no por su nombre, para evitar suplantación si el nombre se libera y se reutiliza) y de la rama `refs/heads/main`.
   - Una service account `turnix-<env>-front-deploy` que solo ese repositorio puede suplantar (`roles/iam.workloadIdentityUser`), con únicamente `roles/firebasehosting.admin` y `roles/serviceusage.serviceUsageConsumer` en el proyecto (Firebase Hosting no admite IAM por site) y ningún rol primitivo.
   - El job de despliegue es el único con `id-token: write`; usa la acción oficial `google-github-actions/auth`, que obtiene credenciales de corta duración.
   - Los identificadores del entorno (proyecto, site, proveedor y service account) se guardan como **variables del entorno `dev` de GitHub**, no en el código. No son secretos.
3. **Responsabilidad sobre `.github/`**: el agente de `arch/` escribe `.github/workflows/`, `.github/scripts/` y `.github/tests/`, como extensión explícita de su carpeta (CI/CD es infraestructura).
4. Mientras no exista `prod`, **`main` despliega en `dev`**. Cuando exista `prod`, `main` pasará a desplegar en `prod` en otro cambio de OpenSpec.

## Alternativas consideradas

- **Clave JSON de una service account guardada en GitHub secrets.** Es lo más sencillo de configurar, pero es una credencial de larga duración: hay que rotarla, puede filtrarse en logs o forks y no se puede restringir a una rama. Descartada.
- **Cloud Build.** Obliga a conectar el repositorio a Google Cloud y a mantener otro sistema de configuración y otro sitio donde mirar los resultados, lejos de las Pull Requests. Descartada.
- **Un único workflow con condiciones por evento** (PR frente a push a `main`). Más difícil de leer, de testear y de restringir en permisos. Descartada en favor de workflows separados con un workflow reutilizable para las comprobaciones.

## Consecuencias

- **Positivas**
  - Cero credenciales de larga duración: no hay claves de service account en GitHub ni en el repositorio.
  - Solo `main` de este repositorio puede obtener credenciales de despliegue; una PR, otra rama o un fork no pueden.
  - Las mismas comprobaciones actúan en las PR y como puerta del despliegue, definidas en un solo sitio.
  - El patrón (workflow reutilizable de comprobaciones + job de despliegue con WIF por entorno) se puede extender a `back`, `solver` y a `prod`.
- **Negativas / a vigilar**
  - Recursos nuevos en GCP (pool, proveedor y service account) y APIs nuevas en el bootstrap (`iam`, `iamcredentials`, `sts`), que se aplican a mano con aprobación del humano.
  - Un pool de WIF borrado queda 30 días en *soft delete* y su id no se puede reutilizar en ese tiempo: no se destruye salvo necesidad.
  - La Firebase CLI con credenciales federadas podría necesitar algún permiso no previsto; se detectaría en el primer despliegue y se resolvería con el rol predefinido mínimo en un cambio de OpenSpec.
  - La protección de ramas y del entorno `dev` de GitHub (checks requeridos) la configura el humano; no se automatiza.
  - Nuevas herramientas de verificación: `actionlint` y PyYAML (tests estructurales de los workflows).
