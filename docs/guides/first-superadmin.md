# Guía: crear el primer superadministrador de un entorno

Procedimiento de operación para dar de alta el primer superadministrador (`SuperAdmin`) de un entorno de Turnix (cambio de OpenSpec `auth-authorization-docs`, spec `api-auth`, issue #25). Como no existe el autorregistro ([ADR 0002](../adr/0002-autorizacion-bd-servicio-en-ruta.md)), es la única forma de entrar por primera vez en un entorno nuevo: a partir de ahí, el superadministrador crea los Servicios y sus administradores desde la aplicación.

> El comando `create-superadmin` y el endpoint `GET /api/v1/me` los implementa la issue #27 (`back`, cambio `back-auth-users`). La infraestructura que necesita (Firebase Auth con email y contraseña y el registro público desactivado, Cloud SQL privado con autenticación IAM, permisos de la service account del back y el job de administración `turnix-<entorno>-back-admin`) la aporta la issue #26 (`arch`, cambio `auth-database-infra`, [ADR 0003](../adr/0003-acceso-privado-base-de-datos.md)); la pantalla de login la aporta la issue #28 (`front`, cambio `front-auth`); la verificación de la [sección 4](#4-verificación) puede hacerse en el front o con `curl`.

> **La ejecuta una persona (operador)** con aprobación del humano responsable del entorno: crea un usuario real en Firebase y en la base de datos del entorno.

En los ejemplos se usa la usuaria ficticia `Ana Pérez Ficticia` (`ana.perez@example.com`); sustitúyela por los datos reales, que **nunca** se versionan.

## 1. Requisitos previos

- **Entorno desplegado** con la infraestructura de #26 aplicada y sus pasos manuales hechos ([guía de despliegue en `dev`, §4.4](deploy-dev.md#44-autenticación-y-base-de-datos-pasos-manuales)):
  - Firebase Auth / Identity Platform con el proveedor de email y contraseña habilitado y el registro público desactivado.
  - Cloud SQL (`turnix-<entorno>-db`, base de datos `turnix`) con los privilegios SQL iniciales concedidos al usuario IAM del back.
  - La service account del back `turnix-<entorno>-back` con sus roles de Cloud SQL y de administración de usuarios de Firebase (`roles/firebaseauth.admin`).
  - El job de administración `turnix-<entorno>-back-admin` con la **misma imagen** que el back publicado (§4.4, paso 6, de la guía de despliegue).
  - Las migraciones del back aplicadas en la base de datos (`alembic upgrade head` en el job, ver [sección 2.1](#21-aplicar-las-migraciones)).
- **Credenciales de operador** de Google Cloud con permiso para ejecutar el job con argumentos propios (`run.jobs.run` y `run.jobs.runWithOverrides`, p. ej. `roles/run.developer` o `Owner` en `dev`) y leer sus logs (`roles/logging.viewer`). El operador **no** necesita acceso a la base de datos ni permisos de Firebase: el comando se ejecuta dentro de la VPC del entorno con la identidad del back, que es quien tiene esos permisos ([arquitectura §4](../architecture.md#4-seguridad)).
- `gcloud` autenticado con esas credenciales. No hace falta instalar el back en local.
- **Sin secretos en el repositorio:** no hay credenciales de base de datos (el back se autentica con IAM); las de Google Cloud son las del operador (`gcloud auth login`) y nunca se escriben en ficheros versionados ni se pegan en issues o PRs.

## 2. Crear el superadministrador

Cloud SQL solo tiene IP privada, así que los comandos no se ejecutan en el equipo del operador sino en el job de administración `turnix-<entorno>-back-admin`, que corre dentro de la VPC del entorno con la identidad y la configuración de BD del back. Antes de nada, el job debe tener la **misma imagen** que el back publicado ([guía de despliegue, §4.4, paso 6](deploy-dev.md#44-autenticación-y-base-de-datos-pasos-manuales)).

En los ejemplos, `dev` con el proyecto ficticio `turnix-dev-example`:

- `--args` es una lista separada por comas que sustituye a los argumentos del contenedor **solo en esta ejecución**; la definición del job no cambia. La imagen del back no define `ENTRYPOINT`, así que el **primer elemento de `--args` es el programa** que se ejecuta (`alembic` o `turnix-back`).
- `--wait` espera a que termine e indica el nombre de la ejecución (`turnix-dev-back-admin-xxxxx`), que hace falta para leer sus logs ([más abajo](#leer-el-enlace-en-cloud-logging)).

### 2.1. Aplicar las migraciones

La tabla `users` la crea la migración del back. Antes del primer alta, y después de cada actualización de la imagen del job que traiga migraciones nuevas, se aplican en el job (la imagen incluye `alembic.ini` y `alembic/`):

```bash
gcloud run jobs execute turnix-dev-back-admin \
  --region europe-southwest1 --project turnix-dev-example --wait \
  --args="alembic,upgrade,head"
```

Es idempotente: si la base de datos ya está en la última versión, no hace nada.

### 2.2. Crear el superadministrador

```bash
gcloud run jobs execute turnix-dev-back-admin \
  --region europe-southwest1 --project turnix-dev-example --wait \
  --args="turnix-back,create-superadmin,--email,ana.perez@example.com,--name,Ana Pérez Ficticia"
```

`turnix-back create-superadmin` (equivale a `python -m turnix_back.cli create-superadmin`) recibe solo `--email` y `--name`, ambos obligatorios. El comando:

1. **Normaliza y valida** los datos antes de hacer nada: el email se pasa a minúsculas, se le quitan todos los espacios y se valida su formato (`  Ana.Perez@Example.com ` queda como `ana.perez@example.com`); al nombre se le quitan los espacios de los extremos. Si el email no tiene un formato válido o el nombre queda vacío, termina con código `1` y un mensaje en español (`Error: El email no tiene un formato válido.` o `Error: El nombre no puede estar vacío.`) sin crear nada.
2. Busca la cuenta de Firebase Auth por email y, si no existe, la crea con el Admin SDK (sin contraseña).
3. Crea su fila en la tabla `users` del back con ese uid, email y nombre, activa y con `is_super_admin = true` (o promueve la que ya existe, ver [Idempotencia](#idempotencia)).
4. Genera un **enlace para que la usuaria fije su contraseña** y lo escribe en su salida, que queda en Cloud Logging:

   ```text
   Superadministrador creado: Ana Pérez Ficticia <ana.perez@example.com>
   Enlace para fijar la contraseña (personal; compártelo en privado): https://...
   ```

### Leer el enlace en Cloud Logging

La salida del job no aparece en la terminal del operador: se lee en Cloud Logging, filtrando por la ejecución.

```bash
gcloud run jobs executions list --job turnix-dev-back-admin \
  --region europe-southwest1 --project turnix-dev-example --limit 5   # si no anotaste el nombre de la ejecución

gcloud logging read \
  'resource.type="cloud_run_job"
   AND resource.labels.job_name="turnix-dev-back-admin"
   AND labels."run.googleapis.com/execution_name"="<nombre-de-la-ejecución>"' \
  --project turnix-dev-example --freshness 1h --order asc \
  --format 'value(textPayload)'
```

También se ve en la consola: *Cloud Run* → *Jobs* → `turnix-dev-back-admin` → la ejecución → *Logs*.

- Si la ejecución falla, el job **no la reintenta** (`max_retries = 0`): se revisa el error en los mismos logs y se repite el comando (es idempotente, ver más abajo).
- El enlace queda en los logs del proyecto, visibles para quien tenga permiso de lectura de logs en él: limita ese permiso a los operadores del entorno y, si el enlace se filtra o caduca, usa la alternativa sin enlace de la [sección 3](#3-fijar-la-contraseña).

Solo recibe email y nombre. **Nunca se pasa una contraseña**: ni en argumentos (quedarían en el historial de la shell y en la lista de procesos), ni en variables versionadas. El comando tampoco escribe contraseñas en los logs.

### Idempotencia

El comando se puede repetir sin riesgo: es idempotente por email (ya normalizado). Si la cuenta ya existe en Firebase, la reutiliza; si la fila ya existe en la base de datos, no la duplica ni falla: la deja con `is_super_admin = true` sin cambiar su uid, su nombre ni su estado, y la salida dice `Superadministrador ya existía; queda como superadministrador: ...`. En cada ejecución genera un enlace nuevo para fijar la contraseña.

**Usuario desactivado.** Si la fila existe con `is_active = false`, el comando la deja con `is_super_admin = true` pero **no la reactiva**, y avisa:

```text
Aviso: el usuario está desactivado. Es superadministrador, pero no podrá acceder a Turnix hasta que se reactive.
```

Mientras siga desactivado, `GET /api/v1/me` le responde `403`.

**Conflictos entre Firebase y la base de datos.** Si el email y el uid no coinciden entre Firebase y la tabla `users`, el comando termina con código `1` **sin cambiar nada en la base de datos**, porque es una incoherencia que debe revisar una persona antes de repetir el alta:

- La fila con ese email está vinculada a otra cuenta de Firebase (otro uid): `Error: Ya existe un usuario con ese email vinculado a otra cuenta de Firebase. No se ha cambiado nada: revisa la incoherencia antes de repetir el alta.`
- La cuenta de Firebase de ese email ya está vinculada a una fila con otro email: `Error: La cuenta de Firebase de ese email ya está vinculada a un usuario con otro email. No se ha cambiado nada: revisa la incoherencia antes de repetir el alta.`

## 3. Fijar la contraseña

El operador envía el enlace a la usuaria por un canal privado; quien lo abre fija su contraseña en Firebase. El enlace es personal y caduca: no se comparte en canales públicos, issues ni PRs.

Alternativa sin enlace: la usuaria abre la pantalla de login del front y usa **«¿Has olvidado tu contraseña?»** con su email; Firebase le envía el correo para fijarla (pantalla `/recuperar-contrasena`, cambio `front-auth`).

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

Si la respuesta es `401`, el token falta, es inválido o ha caducado. Si es `403`, el usuario no existe en la base de datos o está desactivado: si no existe, repite el comando de la [sección 2.2](#22-crear-el-superadministrador) (es idempotente) en el job del entorno correcto; si está desactivado, el comando no lo reactiva (ver [Idempotencia](#idempotencia)). Los errores tienen cuerpo `application/problem+json`. Contrato completo en [`docs/contracts/README.md`](../contracts/README.md#autenticación-bearerauth).

## 5. Referencias

- Decisión de autorización: [ADR 0002](../adr/0002-autorizacion-bd-servicio-en-ruta.md).
- Contrato de autenticación y `GET /api/v1/me`: [`docs/contracts/README.md`](../contracts/README.md#autenticación-bearerauth).
- Acceso privado a la base de datos y job de administración: [ADR 0003](../adr/0003-acceso-privado-base-de-datos.md).
- Seguridad en la arquitectura: [`docs/architecture.md` §4](../architecture.md#4-seguridad).
- Despliegue del entorno: [guía de despliegue en `dev`](deploy-dev.md).
- Roles y reglas de alta: [PRD §3](../PRD.md).
