# Proposal

> Origen: issue [#25](https://github.com/iduetxe/Turnix/issues/25) de `iduetxe/Turnix` — «Autenticación (docs): ADR 0002 de autorización, contrato /me y guía del SuperAdmin». Subtarea de [#24](https://github.com/iduetxe/Turnix/issues/24) (sistema de autenticación). Rama `feature/25-auth-authorization-docs`.

## Why

#24 introduce el primer sistema de autenticación. Antes de que `arch` (#26), `back` (#27) y `front` (#28) lo implementen hay que fijar **cómo se autoriza** cada petición y **qué contrato** expone el back. Hoy `docs/architecture.md` §4 deja *Pendiente* cómo se indica el Servicio activo, y el contrato solo tiene endpoints públicos.

Cubre PRD §3: roles Superadministrador / Administrador / Trabajador, sin autorregistro y con cambio de servicio del superadministrador. También cubre PRD §6 (seguridad: control de acceso basado en roles y aislamiento multi-tenant).

## What Changes

- **ADR 0002** (`docs/adr/0002-autorizacion-bd-servicio-en-ruta.md`):
  - Firebase Auth solo identifica (uid, email).
  - La autorización se resuelve en la BD del back en cada petición.
  - El Servicio va en la ruta (`/api/v1/services/{service_id}/...`): 404 sin acceso al servicio y 403 sin el rol requerido.
  - Sin autorregistro.
  - Se descarta usar custom claims.
- **`docs/architecture.md` §4 Seguridad**: refleja el ADR y elimina el punto *Pendiente* del Servicio activo.
- **Contrato front ↔ back** (este cambio **define un contrato**): esquema de seguridad `bearerAuth` (ID token de Firebase) y `GET /api/v1/me` → `name`, `email`, `is_super_admin`, con respuestas 401/403.
  - Se documenta en `docs/contracts/README.md` como *Pendiente (#27)*, con el ejemplo `docs/contracts/examples/me-response.json`.
  - `docs/contracts/openapi.yaml` **no se edita** en este cambio: se genera desde el back (hook `pre-commit`, test de contrato y CI lo impiden). Lo regenera #27 al implementar el endpoint.
  - Por decisión del humano, el criterio de #25 «`openapi.yaml` válido con `bearerAuth` y `/me`» se traslada a #27.
- **Guía de operación** `docs/guides/first-superadmin.md`: cómo crear el primer superadministrador de un entorno con el comando previsto en #27 (`uv run python -m turnix_back.cli create-superadmin --email … --name …`). Queda marcada *Pendiente* hasta que #27 se mergee.

## Capabilities

### New Capabilities
- `api-auth`: autenticación y autorización del API del back. Cubre el token bearer de Firebase, `GET /api/v1/me`, las rutas de Servicio con 404/403, la ausencia de autorregistro y el alta del primer superadministrador.

### Modified Capabilities
Ninguna. `api-contract` (cuyo requisito enumera solo `/health` y `/api/v1/ping`) lo modifica #27, que es quien regenera `openapi.yaml`.

## Impact

- **Carpetas**: solo `docs/`. `back`, `front`, `arch` y `solver` no se tocan; sus partes van en #26, #27 y #28.
- **Contratos**: se define el contrato de autenticación y de `GET /api/v1/me`. `openapi.yaml` no cambia.
- **Dependencias**: ninguna.
- **Fuera de alcance**:
  - todo el código e infraestructura;
  - las tablas `users`, servicios y membresías;
  - el alta de servicios, administradores y trabajadores;
  - el selector de servicio del superadministrador;
  - los proveedores externos (Google, Microsoft) y MFA.
- **Glosario**: no se introducen términos de dominio nuevos. Si `User` debe entrar en el glosario se decide en #27.
