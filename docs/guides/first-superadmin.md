# Guía: crear el primer superadministrador de un entorno

Procedimiento de operación para dar de alta el primer superadministrador (`SuperAdmin`) de un entorno de Turnix (cambio de OpenSpec `auth-authorization-docs`, spec `api-auth`, issue #25). Como no existe el autorregistro ([ADR 0002](../adr/0002-autorizacion-bd-servicio-en-ruta.md)), es la única forma de entrar por primera vez en un entorno nuevo: a partir de ahí, el superadministrador crea los Servicios y sus administradores desde la aplicación.

> ***Pendiente (#27).*** El comando `create-superadmin` y el endpoint `GET /api/v1/me` aún no existen: los implementa la issue #27 (`back`), que revisará esta guía y ajustará lo que cambie. La infraestructura que necesita (Firebase Auth con email y contraseña, Cloud SQL y permisos de la service account del back) llega con la issue #26 (`arch`), y la pantalla de login con la issue #28 (`front`). Hasta que estén mergeadas, esta guía describe el procedimiento previsto, no uno ejecutable.

> **La ejecuta una persona (operador)** con aprobación del humano responsable del entorno: crea un usuario real en Firebase y en la base de datos del entorno.

En los ejemplos se usa la usuaria ficticia `Ana Pérez Ficticia` (`ana.perez@example.com`); sustitúyela por los datos reales, que **nunca** se versionan.

## 1. Requisitos previos

- **Entorno desplegado** (*Pendiente (#26)*): Firebase Auth / Identity Platform con el proveedor de email y contraseña habilitado y el registro público desactivado, Cloud SQL con las migraciones del back aplicadas y el back publicado (ver [guía de despliegue en `dev`](deploy-dev.md)).
- **Acceso a la base de datos del entorno** desde el equipo del operador. Cloud SQL solo tiene IP privada ([arquitectura §4](../architecture.md#4-seguridad)); la forma concreta de conectarse se documentará con #26 y #27.
- **Credenciales de operador** de Google Cloud con permiso para gestionar usuarios de Firebase en el proyecto del entorno (el comando usa el Admin SDK de Firebase).
- El back instalado en local (`cd back && uv sync --frozen`, ver [`back/README.md`](../../back/README.md)).
- **Sin secretos en el repositorio:** las credenciales de la base de datos y de Google Cloud se toman del entorno del operador (Secret Manager, ADC de `gcloud`); nunca se escriben en ficheros versionados ni se pegan en issues o PRs.

## 2. Crear el superadministrador

Desde `back/`, con la configuración del entorno apuntando a su base de datos y a su proyecto de Firebase:

```bash
cd back
uv run python -m turnix_back.cli create-superadmin \
  --email ana.perez@example.com \
  --name "Ana Pérez Ficticia"
```

El comando:

1. Crea la cuenta en Firebase Auth con el Admin SDK (sin contraseña).
2. Crea su fila en la base de datos del back con ese uid, email y nombre, activa y con `is_super_admin = true`.
3. Genera un **enlace para que la usuaria fije su contraseña** y lo muestra al operador.

Solo recibe email y nombre. **Nunca se pasa una contraseña**: ni en argumentos (quedarían en el historial de la shell y en la lista de procesos), ni en variables versionadas. El comando tampoco escribe contraseñas en los logs.

### Idempotencia

El comando se puede repetir sin riesgo. Si el usuario ya existe en Firebase o en la base de datos, no lo duplica ni falla: lo deja con `is_super_admin = true`.

## 3. Fijar la contraseña

El operador envía el enlace a la usuaria por un canal privado; quien lo abre fija su contraseña en Firebase. El enlace es personal y caduca: no se comparte en canales públicos, issues ni PRs.

Alternativa sin enlace: la usuaria abre la pantalla de login del front y usa **«¿Has olvidado tu contraseña?»** con su email; Firebase le envía el correo para fijarla (*Pendiente (#28)*).

## 4. Verificación

1. La usuaria inicia sesión en el front con `ana.perez@example.com` y la contraseña que ha fijado.
2. El front llama a `GET /api/v1/me` con su ID token y muestra su nombre. La respuesta debe ser `200` con `is_super_admin: true`, como en el ejemplo del contrato [`docs/contracts/examples/me-response.json`](../contracts/examples/me-response.json):

   ```json
   {
     "name": "Ana Pérez Ficticia",
     "email": "ana.perez@example.com",
     "is_super_admin": true
   }
   ```

Para comprobarlo a mano con `curl` (`ID_TOKEN` es el ID token de Firebase de la sesión; no lo pegues en ningún sitio compartido):

```bash
curl -s -H "Authorization: Bearer $ID_TOKEN" "$BACK_URL/api/v1/me"
```

Si la respuesta es `401`, el token falta, es inválido o ha caducado. Si es `403`, el usuario no existe en la base de datos o está desactivado: repite el comando de la [sección 2](#2-crear-el-superadministrador) (es idempotente) contra la base de datos correcta. Contrato completo en [`docs/contracts/README.md`](../contracts/README.md#autenticación-bearerauth).

## 5. Referencias

- Decisión de autorización: [ADR 0002](../adr/0002-autorizacion-bd-servicio-en-ruta.md).
- Contrato de autenticación y `GET /api/v1/me`: [`docs/contracts/README.md`](../contracts/README.md#autenticación-bearerauth).
- Seguridad en la arquitectura: [`docs/architecture.md` §4](../architecture.md#4-seguridad).
- Despliegue del entorno: [guía de despliegue en `dev`](deploy-dev.md).
- Roles y reglas de alta: [PRD §3](../PRD.md).
