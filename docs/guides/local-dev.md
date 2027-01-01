# Guía: arrancar Turnix en local

Esta guía explica cómo levantar Turnix completo en tu máquina con un solo comando, [`arch/scripts/dev-local.sh`](../../arch/scripts/dev-local.sh), para desarrollar y para la prueba manual del inicio de sesión. No toca ningún recurso real: la base de datos es un contenedor de Docker y la autenticación usa el emulador de Firebase Auth con el proyecto de demostración `demo-turnix`, que no necesita credenciales.

Decisión de diseño: D12 del cambio de OpenSpec [`front-auth`](../../openspec/changes/archive/2026-12-31-front-auth/design.md). Resumen para `arch/` en el [§11 de `arch/README.md`](../../arch/README.md#11-arrancar-turnix-en-local).

## 1. Qué levanta

| Pieza | Dirección | Detalle |
|---|---|---|
| Base de datos | `localhost:5434` | Postgres 17 en Docker, contenedor `turnix-local-db` con volumen `turnix-local-db-data`; base de datos y usuario `turnix`. |
| Migraciones | — | `uv run alembic upgrade head` desde `back/`. |
| Emulador de Firebase Auth | `127.0.0.1:9099` | Proyecto `demo-turnix`. |
| Interfaz del emulador | `http://127.0.0.1:4000` | Para ver, crear y editar cuentas del emulador. |
| Superadministrador local | — | `admin@example.com` («Administrador»), solo si falta. |
| Back | `http://127.0.0.1:8000` | `fastapi dev` con recarga en caliente; salud en `http://127.0.0.1:8000/health`. |
| Front | `http://localhost:5173` | `pnpm dev` (Vite) conectado al emulador. |

Abre el front siempre en **`http://localhost:5173`**, no en `127.0.0.1:5173`: el CORS del back solo admite el origen `localhost`, así que desde `127.0.0.1` las llamadas al back fallan.

Se usa un Postgres propio en el puerto 5434, y no el servicio `db` de `back/docker-compose.yml` (puerto 5432), para no chocar con otros Postgres locales.

## 2. Requisitos

En el `PATH`: `docker` (con el daemon en marcha y permisos para tu usuario), `uv`, `pnpm`, `firebase` (Firebase CLI) y `curl`. Si falta alguna, el script se detiene antes de arrancar nada con `Error: no se encuentra "<herramienta>" en el PATH…`.

Las dependencias de `back/` (`uv sync`) y de `front/` (`pnpm install`) se instalan solas la primera vez, si faltan `back/.venv` o `front/node_modules`.

Los puertos 8000, 5173, 9099 y 4000 deben estar libres. El 5434 también, salvo que lo esté usando el propio contenedor `turnix-local-db`.

## 3. Arranque rápido

Desde la raíz del repositorio:

```bash
arch/scripts/dev-local.sh            # arranca (o reutiliza) todo
arch/scripts/dev-local.sh --reset    # borra los datos y arranca de cero (§7)
arch/scripts/dev-local.sh --help     # ayuda
```

El script se queda en primer plano. Cuando todo responde, imprime un resumen con el front, el back, la interfaz del emulador, la base de datos, el usuario y la carpeta de registros, y termina con `Pulsa Ctrl+C para pararlo todo.`

**Ctrl+C** lo para todo de forma ordenada: el front, el back, el emulador (que exporta sus cuentas para el siguiente arranque) y el contenedor de la BD. Si cualquiera de los procesos termina por su cuenta, el script también para todo e indica qué registro revisar.

### 3.1. Variables de entorno

Todas son opcionales:

| Variable | Por defecto | Uso |
|---|---|---|
| `TURNIX_LOCAL_DB_PORT` | `5434` | Puerto local de Postgres. |
| `TURNIX_LOCAL_DB_CONTAINER` | `turnix-local-db` | Nombre del contenedor; el volumen es `<contenedor>-data`. |
| `TURNIX_LOCAL_ADMIN_EMAIL` | `admin@example.com` | Email del superadministrador local (se pasa a minúsculas). |
| `TURNIX_LOCAL_ADMIN_NAME` | `Administrador` | Nombre del superadministrador (el que muestra el bloque de usuario de la barra superior). |
| `TURNIX_LOCAL_ADMIN_PASSWORD` | — | Si se define, se fija como contraseña del superadministrador en el emulador **en cada arranque**. Nunca se imprime. |
| `TURNIX_LOCAL_TIMEOUT` | `120` | Segundos de espera por cada pieza antes de darla por fallida. |
| `TURNIX_LOCAL_POLL_INTERVAL` | `1` | Segundos entre comprobaciones. |

Ejemplo: `TURNIX_LOCAL_DB_PORT=5435 arch/scripts/dev-local.sh`.

### 3.2. Directorio de estado

Todo el estado vive fuera del repositorio, en `${XDG_STATE_HOME:-$HOME/.local/state}/turnix-local/`:

```
turnix-local/
├── logs/            ← registros (§6)
├── emulator/
│   └── firebase.json  ← configuración del emulador, generada en cada arranque
└── emulator-data/   ← cuentas del emulador, persistidas entre arranques
```

Los datos de la BD están en el volumen de Docker `turnix-local-db-data`, no en esta carpeta.

## 4. Primer acceso con `admin@example.com`

El script crea el superadministrador local con `turnix-back create-superadmin` (el mismo comando de la [guía del primer superadministrador](first-superadmin.md), aquí contra la BD local y el emulador) **solo si hace falta**: si el usuario falta en la BD o en el emulador, o si el uid de Firebase de la BD no coincide con el del emulador. En los demás arranques indica `El superadministrador admin@example.com ya existe.`

Ninguna contraseña está versionada. Para fijarla, elige una de estas opciones:

- **Enlace (primera vez).** Al crear el usuario, la salida muestra `Enlace para fijar la contraseña (personal; compártelo en privado): …`. Ábrelo en el navegador: lo sirve el emulador y permite elegir la contraseña. El resumen final te lo recuerda con «fija su contraseña con el enlace de arriba». La salida también queda en `logs/superadmin.log`.
- **`TURNIX_LOCAL_ADMIN_PASSWORD`.** Si se define al arrancar, el script fija esa contraseña en el emulador en cada arranque, sin imprimirla. Para no dejarla en el historial de la shell, puedes leerla sin eco:

  ```bash
  read -rs TURNIX_LOCAL_ADMIN_PASSWORD && export TURNIX_LOCAL_ADMIN_PASSWORD
  arch/scripts/dev-local.sh
  ```

La contraseña se guarda en las cuentas del emulador (`emulator-data/`), así que sigue valiendo en los siguientes arranques hasta que hagas `--reset`.

Después, abre `http://localhost:5173` e inicia sesión con `admin@example.com` y la contraseña elegida. Comprueba que:

- Llegas a los Cuadrantes del «Servicio de ejemplo» (`/00000000-0000-4000-8000-000000000001/cuadrantes`), con el menú lateral a la izquierda y el marcador «En progreso». El servicio es provisional: el back todavía no expone los servicios del usuario ([arquitectura §8.2](../architecture.md#82-navegación-y-layout)).
- A la derecha de la barra superior, el bloque de usuario muestra «Servicio de ejemplo» y, debajo, «Administrador». Al pulsarlo se abre un menú con «Cerrar sesión».
- `http://localhost:5173/estado` muestra el entorno (`local` por defecto) y «API: pong (versión …)».

## 5. Probar «Acceso no autorizado»

Una cuenta que existe en Firebase pero no en la tabla `users` del back recibe `403` en `GET /api/v1/me`, y el front muestra «Acceso no autorizado». Para probarlo:

1. Abre la interfaz del emulador en `http://127.0.0.1:4000`, pestaña *Authentication*, y añade un usuario con un email ficticio (p. ej. `sin-acceso@example.com`) y una contraseña cualquiera. Créalo **solo** en el emulador, no en la BD.
2. En `http://localhost:5173`, cierra la sesión si la tienes iniciada (menú del bloque de usuario de la barra superior → «Cerrar sesión») e inicia sesión con esa cuenta.
3. Debe aparecer «Acceso no autorizado» con el botón «Cerrar sesión», sin menú lateral ni barra superior.

Las cuentas que crees en el emulador se conservan entre arranques; `--reset` las borra.

## 6. Registros

En `${XDG_STATE_HOME:-$HOME/.local/state}/turnix-local/logs/`:

| Fichero | Contenido |
|---|---|
| `migrations.log` | Salida de `alembic upgrade head`. |
| `emulator.log` | Emulador de Firebase Auth. |
| `superadmin.log` | Salida de `create-superadmin` (solo cuando se crea el usuario; incluye el enlace). |
| `back.log` | Back (`fastapi dev`), con cada petición. |
| `front.log` | Servidor de desarrollo del front (Vite). |

Para seguir uno en directo: `tail -f "${XDG_STATE_HOME:-$HOME/.local/state}/turnix-local/logs/back.log"`. La BD no tiene fichero propio: usa `docker logs turnix-local-db`.

Cuando una pieza falla o no responde a tiempo, el script muestra las últimas 20 líneas de su registro y el nombre del fichero que conviene revisar.

## 7. Empezar de cero (`--reset`)

```bash
arch/scripts/dev-local.sh --reset
```

Antes de arrancar borra las cuentas del emulador (`emulator-data/`), el contenedor de la BD y su volumen; después arranca como la primera vez, con las migraciones desde cero y el superadministrador creado de nuevo (con un enlace nuevo para fijar la contraseña, o con `TURNIX_LOCAL_ADMIN_PASSWORD`). Se pierden todos los datos locales.

## 8. Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| `Error: el puerto <puerto> (<pieza>) está ocupado por <proceso> (PID <n>)` o `…por contenedor Docker <nombre>` | Otro proceso usa ese puerto (8000, 5173, 9099, 4000 o el de la BD). El mensaje nombra el proceso o el contenedor: páralo. Para la BD también puedes elegir otro puerto con `TURNIX_LOCAL_DB_PORT`. Un Postgres que ya tengas en el 5432 no molesta, porque Turnix local usa el 5434. |
| `Error: el contenedor turnix-local-db ya existe publicado en el puerto <X>, no en el <Y>` | El contenedor se creó con otro puerto. Arranca con `TURNIX_LOCAL_DB_PORT=<X>` o recréalo con `--reset`. |
| `Error: create-superadmin ha fallado; revisa …/superadmin.log` | Normalmente la BD y el emulador no cuadran (p. ej. se han borrado las cuentas del emulador pero no la BD, o al revés). Usa `--reset`. |
| `Error: El emulador de Auth no responde tras 120 s` o `…ha terminado antes de estar listo` | El emulador no ha arrancado. Revisa `logs/emulator.log` (versión o instalación de la Firebase CLI, puertos 9099 o 4000). Si tarda más en tu máquina, sube `TURNIX_LOCAL_TIMEOUT`. |
| `Error: las migraciones han fallado; revisa …/migrations.log` | Revisa `migrations.log`. Si la BD local quedó en un estado incoherente, `--reset`. |
| `Error: no se encuentra "<herramienta>" en el PATH` | Instala la herramienta que falta: `docker`, `uv`, `pnpm`, `firebase` o `curl`. |
| El front carga, pero falla al hablar con el back | Lo has abierto en `127.0.0.1:5173`. Usa `http://localhost:5173` (CORS). |
| «El email o la contraseña no son correctos» con `admin@example.com` | Aún no has fijado la contraseña, o has hecho `--reset` y el enlace anterior ya no vale. Usa el enlace nuevo o `TURNIX_LOCAL_ADMIN_PASSWORD`. |

## 9. Prueba manual: lista de comprobaciones

Con todo en marcha y el front en `http://localhost:5173`:

- [ ] **Rutas protegidas:** sin sesión, abrir una ruta protegida (p. ej. `/catalogo-ui`) lleva a `/login`; tras iniciar sesión se vuelve a la ruta pedida.
- [ ] **Inicio:** con `admin@example.com`, `/` lleva a los Cuadrantes del «Servicio de ejemplo» (`/00000000-0000-4000-8000-000000000001/cuadrantes`), con el menú lateral y el marcador «En progreso».
- [ ] **Bloque de usuario:** a la derecha de la barra superior se ve «Servicio de ejemplo» y, debajo, «Administrador»; su menú muestra ambos y «Cerrar sesión», y no ofrece «Cambiar de servicio» (solo hay un servicio).
- [ ] **Recarga:** al recargar la página, la sesión se mantiene.
- [ ] **Cerrar sesión:** «Cerrar sesión», en el menú del bloque de usuario, lleva a `/login` y las rutas protegidas vuelven a pedir sesión.
- [ ] **403:** una cuenta creada solo en el emulador (§5) ve «Acceso no autorizado», sin menú lateral, y puede cerrar sesión.
- [ ] **Credenciales incorrectas:** una contraseña errónea muestra «El email o la contraseña no son correctos».
- [ ] **Menú lateral:** aparece desplegado la primera vez; tras plegarlo y recargar sigue plegado, y tras desplegarlo y recargar, desplegado.
- [ ] **Pestañas y fichas:** cada pestaña tiene su URL (p. ej. `/<uuid>/servicio/guardias`), y atrás y recargar la mantienen; `/<uuid>/plantilla/7/contrato` muestra «← Plantilla», el título «Trabajador» y las pestañas del trabajador.
- [ ] **Servicio ajeno:** `/11111111-1111-4111-8111-111111111111/cuadrantes` muestra «Página no encontrada», sin menú lateral.
- [ ] **Estado del API:** `/estado` muestra el entorno y «API: pong (versión …)», sin menú lateral.
- [ ] **Responsive:** revisión visual del inicio de sesión, el layout (menú lateral, barra superior y pestañas) y «Acceso no autorizado» a 375 px y a 1280 px de ancho. A 375 px no hay menú fijo: «Abrir menú» abre el panel, que se cierra al navegar, y el bloque de usuario muestra solo las iniciales.
