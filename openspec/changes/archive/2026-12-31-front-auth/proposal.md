# Proposal

## Why

La issue [#28](https://github.com/iduetxe/Turnix/issues/28) (subtarea de [#24](https://github.com/iduetxe/Turnix/issues/24), sistema de autenticación) cierra el lado del front: el back ya verifica el ID token de Firebase, resuelve la autorización en su base de datos y expone `GET /api/v1/me` (#27, ADR 0002), y arch ya configura Firebase Auth sin registro público (#26). Hoy el front es público, no tiene login y no envía ningún token, así que nadie puede usar el back autenticado desde la web.

Cubre el PRD §2 (roles: Superadministrador, Administrador, Trabajador), §6 (aplicación web responsive en español y accesible) y los requisitos de seguridad de `docs/architecture.md` §4 (identidad con Firebase, autorización en el back, sin autorregistro).

## What Changes

- **front/**
  - Pantalla de inicio de sesión con email y contraseña (SDK web de Firebase Auth), en español, **sin opción de registro**.
  - «¿Has olvidado tu contraseña?»: pide el email y envía el correo de restablecimiento de Firebase con un mensaje neutro (no revela si la cuenta existe). Lo usa también el primer superadministrador para fijar su contraseña.
  - **Todas las rutas protegidas** salvo las de acceso (inicio de sesión y recuperación de contraseña): sin sesión se redirige al inicio de sesión y, tras entrar, a la ruta que se pidió.
  - Envío del ID token (`Authorization: Bearer`) en todas las llamadas al back. Un `401` cierra la sesión y vuelve al inicio de sesión con el aviso de sesión caducada; un `403` muestra «Acceso no autorizado».
  - Tras iniciar sesión, el front llama a `GET /api/v1/me` y muestra en la cabecera «Hola, <nombre>» y la opción «Cerrar sesión».
  - Configuración pública nueva `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` y, opcional, `VITE_FIREBASE_AUTH_EMULATOR_URL` para desarrollo local contra el emulador de Firebase Auth. `scripts/deploy.sh` exige la configuración de Firebase antes de construir.
  - Tests unitarios (Firebase sustituido por un doble) y e2e con Playwright simulando Firebase Auth y el back con `page.route`. Los e2e existentes inician sesión antes de visitar las páginas.
  - Actualización de `front/AGENTS.md` y `front/README.md` (capa `auth/` ya implementada, configuración y emulador).
- **arch/**
  - Registro de la **app web de Firebase** del entorno y salidas de su configuración pública (API key web y `authDomain`).
  - Script `arch/scripts/dev-local.sh` que arranca todo en local (Postgres, migraciones, emulador de Firebase Auth, superadministrador `admin@example.com` si no existe, back y front), con su guía `docs/guides/local-dev.md`.
  - `deploy-front.yml` exige las variables `FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN` del entorno `dev` de GitHub y las pasa al build junto con el proyecto. Solo `validate`, `test` y `plan`; el `apply` y los cambios de variables de GitHub los hace el humano.
- **docs/**
  - `docs/architecture.md` y ADR 0004: la capa `auth/` deja de estar *Pendiente*.
  - `docs/guides/deploy-dev.md`: variables nuevas del entorno `dev` de GitHub y de dónde salen.

**No se modifica ningún contrato de `docs/contracts/`**: `GET /api/v1/me` y `bearerAuth` ya están publicados y el cliente generado (`src/api/schema.gen.ts`) ya incluye `getMe`.

### Fuera de alcance

- Servicios, membresías, alta de administradores y trabajadores, y selector de servicio del superadministrador (issue posterior).
- Login con proveedores externos (Google, Microsoft) y MFA.
- Página propia para fijar la contraseña: se usa la página de acción por defecto de Firebase.
- Vistas distintas según el rol: este cambio solo muestra el nombre del usuario.

## Capabilities

### New Capabilities
- `web-auth`: sesión del usuario en la aplicación web: inicio de sesión, recuperación de contraseña, rutas protegidas, envío del ID token, gestión de 401/403, nombre del usuario en la cabecera y cierre de sesión.

### Modified Capabilities
- `identity-platform`: se añade la app web de Firebase del entorno y la salida de su configuración pública para el build del front.
- `continuous-delivery`: la configuración del entorno del despliegue del front incluye la configuración web de Firebase y se pasa al build.
- `web-hosting`: el procedimiento de publicación del front exige la configuración de Firebase antes de construir.

## Impact

- **Código:** `front/src/auth/` (nuevo), `front/src/api/client.ts` (middleware del token y de 401/403), `front/src/api/me.ts` (nuevo), `front/src/app/` (rutas, guarda, cabecera), `front/src/features/auth/` (nuevo: páginas de acceso), `front/src/lib/config.ts`, `front/scripts/deploy.sh`, `front/tests/e2e/`; `arch/modules/hosting/`, `arch/envs/dev/`, `.github/workflows/deploy-front.yml`; `docs/`.
- **Dependencias nuevas:** `firebase` (SDK web, solo `firebase/app` y `firebase/auth`) en el front; se justifica en `design.md`.
- **Despliegue:** antes del primer despliegue del front con este cambio, el humano aplica `envs/dev` (app web de Firebase) y añade `FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN` al entorno `dev` de GitHub; sin ellas el job de despliegue falla antes de autenticarse.
- **Multi-tenant:** sin impacto: el front no decide accesos; el back sigue siendo la única autoridad.
