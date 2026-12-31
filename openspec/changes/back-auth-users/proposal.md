# Proposal

Issue: [#27 — Autenticación (back): verificación de token, GET /me y comando create-superadmin](https://github.com/iduetxe/Turnix/issues/27), subtarea de #24. Rama `feature/27-back-auth-users`.

## Why

El contrato de autenticación (`bearerAuth`, `GET /api/v1/me`, códigos 401/403) y la decisión de autorizar en la BD ([ADR 0002](../../../docs/adr/0002-autorizacion-bd-servicio-en-ruta.md)) ya están fijados, y la infraestructura (Firebase Auth sin registro, Cloud SQL privado, job de administración) está desplegada en #26. Falta el back: sin persistencia, verificación de token, `GET /me` ni alta del primer superadministrador, nadie puede entrar en un entorno.

Es además la primera vez que el back toca base de datos y crea módulos de dominio. Antes de implementar se fija la **estructura interna del back por módulos** como parte del harness, y se hace cumplir de forma automática con `import-linter` (en `pre-commit` y en CI), para que todas las implementaciones posteriores sigan la misma norma.

Cubre PRD §3 (roles; sin autorregistro; superadministrador de plataforma) y §6 (autenticación con control de acceso por roles).

## What Changes

- **Estructura del back por módulos (harness).** `back/AGENTS.md` define la estructura que siguen todos los módulos: `core/` transversal y un paquete por concepto de dominio con ficheros de nombre fijo (`router.py`, `service.py`, `_repository.py`, `_models.py`, `schemas.py`, `exceptions.py` y los opcionales `domain.py`, `dependencies.py`, `cli.py`), sus capas, sus dependencias permitidas y las reglas multi-tenant. Sin excepciones a la norma.
- **Migración del código existente** (`api/`, `schemas/`, `config.py`) a esa estructura (`core/config.py`, módulo `health/`). Sin cambios de comportamiento.
- **`import-linter`** como comprobación de arquitectura: configuración en `back/pyproject.toml`, ejecutada por el hook `pre-commit` cuando el commit toca `back/` y por el check del back en CI.
- **Persistencia**: SQLAlchemy + Alembic, conexión a Cloud SQL con el Cloud SQL Python Connector e IAM (ADR 0003) y PostgreSQL 17 en Docker para desarrollo y tests de integración.
- **Tabla `users`** (`id`, `firebase_uid`, `email`, `name`, `is_super_admin`, `is_active`, timestamps). Las pertenencias a Servicios quedan para la issue de alta de servicios.
- **Normalización centralizada de campos** en `core/`: el email se pasa a minúsculas, se le quitan todos los espacios en blanco y se valida su formato; al nombre se le hace trim de los extremos.
- **Verificación del ID token** de Firebase (401) y resolución del usuario en la BD (403 si no existe o está desactivado).
- **`GET /api/v1/me`** con `name`, `email` e `is_super_admin`; el contrato OpenAPI se regenera con `bearerAuth` y `getMe` y sube a `0.2.0`.
- **Comando `create-superadmin`** idempotente (Firebase + BD + enlace para fijar la contraseña), ejecutable en el job `turnix-<entorno>-back-admin`.
- Documentación: guía del primer superadministrador y de despliegue (migraciones), contrato, arquitectura, glosario (`User`) y `AGENTS.md` raíz (hook).

## Capabilities

### New Capabilities

- `back-architecture`: estructura interna del back por módulos y su cumplimiento automático (import-linter en local, `pre-commit` y CI).

### Modified Capabilities

- `api-auth`: se añaden la persistencia del usuario (unicidad), la normalización y validación de email y nombre, y el comportamiento detallado de `create-superadmin` (datos normalizados, idempotencia por email, rechazo de datos inválidos sin efectos, contraseña nunca expuesta).
- `api-contract`: el contrato versionado describe además `GET /api/v1/me` con `bearerAuth` y sus respuestas, en la versión `0.2.0`.
- `continuous-delivery`: el check del back en cada PR ejecuta también la comprobación de arquitectura (`lint-imports`).

## Impact

- **Carpetas**: `back/` (estructura, código, tests, `AGENTS.md`, Dockerfile, `docker-compose.yml`), `docs/` (contrato regenerado, `contracts/README.md`, guías, arquitectura, glosario), `.githooks/` (hook y su test), `.github/` (paso nuevo en `back-checks.yml` y su test; responsabilidad de `arch`), `AGENTS.md` raíz (descripción del hook).
- **Contrato entre componentes**: sí, `docs/contracts/openapi.yaml` gana `GET /api/v1/me` y `bearerAuth` (definidos ya en `docs/contracts/README.md` por #25); lo genera el back.
- **Dependencias nuevas** (justificadas en `design.md`): `sqlalchemy`, `alembic`, `pg8000`, `cloud-sql-python-connector`, `firebase-admin`, `email-validator` (vía `pydantic[email]`); de desarrollo, `import-linter`.
- **Fuera de alcance**: tablas `services`, `service_memberships` y `workers`; alta de Servicios, administradores y trabajadores; dependencia de acceso al Servicio (404/403 en `/api/v1/services/{service_id}/...`); pantalla de login (#28); ejecución automática de migraciones en el pipeline de despliegue; `terraform apply`.
- **Multi-tenant**: `users` es una tabla de plataforma (sin `service_id`). No se crea ninguna tabla de tenant, así que no hay tests de aislamiento nuevos; la norma de módulos deja fijado cómo serán.
