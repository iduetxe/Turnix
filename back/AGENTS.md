# AGENTS.md — back/

Lee primero el [`AGENTS.md` de la raíz](../AGENTS.md). Este fichero define cómo se programa el backend y sus guardrails propios. Solo modificas ficheros dentro de `back/`.

## Propósito

API REST de Turnix desplegada en **Cloud Run**. Es la autoridad sobre los datos y las reglas de negocio: configuración del servicio, plantilla, periodos, peticiones, validación en tiempo real del editor manual, publicación y consolidación del histórico anual, exportaciones y orquestación del solver vía **Cloud Tasks**. Persiste en **Cloud SQL (PostgreSQL)**.

## Stack

- Python **3.12**, gestor de dependencias **uv** (`pyproject.toml` + `uv.lock`).
- **FastAPI** + **Pydantic v2** (esquemas de entrada/salida).
- **SQLAlchemy 2.x** (estilo tipado, `Mapped[...]`) + **Alembic** para migraciones; driver `pg8000` (el único síncrono que admite el Cloud SQL Python Connector; también en local y tests).
- **firebase-admin** para verificar ID tokens.
- **google-cloud-tasks** para encolar ejecuciones del solver.
- Exportaciones: `openpyxl` (Excel), `csv` estándar, `icalendar` (.ics); librería de PDF a decidir en el primer cambio que lo requiera (ADR).
- Calidad: **ruff** (lint + format), **mypy --strict**, **pytest** (+ `pytest-asyncio`, `httpx`).
- Tests de integración contra **PostgreSQL en Docker** (`docker compose`), con la misma versión mayor que Cloud SQL.

## Estructura

El back se organiza **por módulos de dominio** (un paquete por concepto del glosario) más un paquete `core/` transversal. Esta norma no admite excepciones por módulo y la comprueba `import-linter` (`uv run lint-imports`) en local, en el hook `pre-commit` y en CI.

```
back/
├── pyproject.toml            ← dependencias, ruff, mypy, pytest y contratos de import-linter ([tool.importlinter])
├── Dockerfile
├── docker-compose.yml        ← servicios `db` (desarrollo) y `db-test` (tests de integración)
├── .env.test                 ← variables de conexión a `db-test` (sin secretos reales)
├── alembic/                  ← migraciones (env.py importa los `_models` de cada módulo)
├── scripts/                  ← publicación en Cloud Run (no entran en la imagen; design D8 de back-deploy-pipeline)
│   ├── back-version.sh       ← versión publicada: <version de [project] en pyproject.toml>-<sha7>
│   └── deploy-back.sh        ← docker build + push → gcloud run services update
├── src/turnix_back/
│   ├── main.py               ← create_app: middlewares, handlers de errores y registro de los routers de cada módulo (bajo /api/v1)
│   ├── cli.py                ← punto de entrada CLI (`turnix-back` / `python -m turnix_back.cli`): registra los cli.py de los módulos
│   ├── openapi_export.py     ← genera docs/contracts/openapi.yaml desde la app
│   ├── core/                 ← transversal; NO importa ningún módulo
│   │   ├── config.py           Settings (pydantic-settings) y dependencia get_settings
│   │   ├── database.py         engine, sesión por petición, session_scope() para CLI, Base declarativa, mixins (id UUID, timestamps)
│   │   ├── security.py         Protocol TokenVerifier + implementación firebase-admin (verificación local del ID token)
│   │   ├── firebase.py         Protocol IdentityProvider + implementación Admin SDK (buscar/crear cuenta, enlace de contraseña)
│   │   ├── errors.py           excepciones base (NotFoundError, UnauthorizedError, ForbiddenError, ConflictError, ValidationError), handlers problem+json (incluido el 422 con `errors`) y problem_responses
│   │   ├── normalization.py    reglas de normalización de campos (única definición): email, nombre de persona y nombre de Servicio
│   │   ├── types.py            tipos Pydantic (Email, PersonName, ServiceName) y de columna SQLAlchemy (EmailType, PersonNameType, ServiceNameType) sobre normalization
│   │   └── logging.py          logs JSON con request_id
│   ├── health/               ← router.py, schemas.py (GET /health, GET /api/v1/ping)
│   ├── users/                ← módulo de plataforma; dependencies.py tiene get_current_user (401/403), que usan todos los módulos, y get_current_super_admin (403 si no es SuperAdmin)
│   ├── services/             ← módulo de plataforma: alta y listado de Servicios (tenants) y pertenencias (ServiceMembership, rol admin/worker)
│   └── <módulo>/             ← módulo tipo (p. ej. users/):
│       ├── router.py           endpoints HTTP del módulo
│       ├── service.py          casos de uso y transacción
│       ├── _repository.py      consultas (privado del módulo)
│       ├── _models.py          modelos SQLAlchemy (privado del módulo)
│       ├── schemas.py          modelos Pydantic de entrada/salida (alineados con openapi.yaml)
│       ├── exceptions.py       errores del módulo (heredan de core/errors.py)
│       ├── domain.py           opcional: reglas de negocio puras
│       ├── dependencies.py     opcional: composición para FastAPI
│       ├── cli.py              opcional: subcomandos del CLI
│       └── internal_router.py  opcional: endpoints /internal/* (callbacks del solver)
└── tests/                    ← espejo de src/turnix_back/
    ├── unit/<módulo>/test_<fichero>.py         sin BD ni red
    │   └── scripts/          ← tests de scripts/ con git, docker y gcloud falsos (sin GCP)
    ├── integration/<módulo>/test_<fichero>.py  API + PostgreSQL real
    └── contract/             ← conformidad con docs/contracts/
```

### Módulos

- Un módulo por concepto del glosario, con nombre en inglés, en plural y en `snake_case` (`users`, `services`, `workers`...). El módulo del tenant es `services/` con su `service.py`, sin excepciones: no existe una capa técnica `services/`.
- Los ficheros tienen **nombre fijo**. `router.py`, `service.py`, `_repository.py`, `_models.py`, `schemas.py` y `exceptions.py` son los ficheros del módulo (se crean los que el módulo necesita); `domain.py`, `dependencies.py`, `cli.py` e `internal_router.py` son opcionales y solo existen si hacen falta. No se inventan otros nombres.
- Un fichero que crece pasa a **paquete con el mismo nombre** (`service.py` → `service/__init__.py` + submódulos); las reglas siguen aplicando igual.

### Responsabilidades y dirección de capas

Dentro de un módulo, cada capa solo importa capas inferiores:

```
router | internal_router | cli  →  dependencies  →  service  →  domain | _repository  →  _models  →  schemas | exceptions
```

- `router`: valida con `schemas`, declara el rol requerido y llama al `service`. **No** toca la sesión, el `_repository`, los `_models` ni `core.database`. No hace `try/except` para mapear errores.
- `service`: casos de uso; orquesta `domain` y `_repository`; es dueño de la transacción (commit/rollback).
- `_repository`: consultas SQLAlchemy; sin commit ni reglas de negocio. En módulos de tenant recibe `service_id` obligatorio en cada método.
- `domain.py`: reglas puras, sin I/O; no importa `_repository`, `_models` ni `core.database`.
- `exceptions.py`: hereda de las excepciones base de `core/errors.py`. El mapeo a HTTP (`application/problem+json`) es central, registrado en `main.py`.
- `dependencies.py`: compone `sesión → _repository → service` para FastAPI. `cli.py` usa la misma composición con `core.database.session_scope()`.
- `core/` es transversal: no importa ningún módulo. Los módulos pueden importar `core`; `main.py`, `cli.py` y `openapi_export.py` importan módulos y `core`.

### Reglas entre módulos

- Un módulo solo usa de otro su `service.py`, `schemas.py`, `exceptions.py` y `dependencies.py` (p. ej. el router de cualquier módulo reutiliza `users.dependencies.get_current_user`); es una regla general, sin excepciones por módulo. **Nunca** su `_repository` ni sus `_models`: el guion bajo los hace privados y `import-linter` lo impide para todos los módulos, presentes y futuros (contrato `private_modules`).
- Los modelos de distintos módulos se relacionan por FK y `relationship("Nombre")` en cadena (sin importar el modelo de otro módulo).
- Sin ciclos entre módulos.
- **Autenticación:** `get_current_user` (ID token → usuario activo de la BD; 401 sin token o con token inválido, 403 si el uid no existe o está desactivado) vive en `users/dependencies.py` y se aplica por endpoint. Para las operaciones reservadas al Superadministrador, el mismo fichero ofrece `get_current_super_admin` (alias `SuperAdminDep`), construida sobre `get_current_user`: 403 (`SuperAdminRequiredError`) si el usuario no tiene `is_super_admin`. El futuro módulo `auth/` (autorización por Servicio, 404/403) importará `users`, **nunca al revés**: si `users` importase `auth` habría un ciclo.
- `alembic/env.py` importa los `_models` de cada módulo; queda fuera del paquete `turnix_back` y no rompe la regla. En ejecución los modelos se cargan porque cada `_repository` importa los suyos y `main.py`/`cli.py` importan todos los módulos.

### Módulos de plataforma y módulos de tenant

- **Plataforma** (sin `service_id`): `users` y `services`. Sus rutas no llevan tenant (`/api/v1/me` y la colección `/api/v1/services`: alta y listado de los Servicios accesibles). Las tablas `services` y `service_memberships` no son datos de un Servicio: son el catálogo de tenants y quién accede a cada uno; el aislamiento del listado lo da el filtro por el `user_id` del usuario autenticado.
- **Tenant**: todos los demás. Sus tablas tienen `service_id`, cada método de su `_repository` recibe `service_id` obligatorio y sus routers cuelgan de `/api/v1/services/{service_id}/...` ([ADR 0002](../docs/adr/0002-autorizacion-bd-servicio-en-ruta.md)).

### Normalización de campos

- Las reglas de normalización viven **solo** en `core/normalization.py` (`normalize_email`: minúsculas, sin ningún carácter de espacio y formato validado; `normalize_name`: trim de los extremos, vacío → error; `normalize_service_name`: trim de los extremos, vacío → error, sin caracteres de control ni de formato invisibles (categorías Unicode `Cc`/`Cf`) y como máximo 100 caracteres). Nadie las reimplementa.
- Los `schemas` y los argumentos del CLI usan los tipos `Email`, `PersonName` y `ServiceName` de `core/types.py`; las columnas usan `EmailType`, `PersonNameType` y `ServiceNameType`, que normalizan al escribir y al buscar. Los errores de normalización son `ValidationError` de `core/errors.py` (422 en la API, código ≠ 0 en el CLI).

### Comprobación automática (import-linter)

Los contratos están en `[tool.importlinter]` de `pyproject.toml`:

1. **Capas dentro de cada módulo** (`layers`, `containers = turnix_back.*`, todas las capas opcionales): la dirección de capas de arriba.
2. **Los routers no acceden a datos** (`forbidden`, indirectos permitidos): `router`/`internal_router` no importan `_repository`, `_models` ni `core.database`.
3. **`domain` es puro** (`forbidden`): `domain` no importa `_repository`, `_models` ni `core.database`.
4. **`_repository` y `_models` son privados de su módulo** (`private_modules`).
5. **Primer nivel** (`layers`, `exhaustive = true`): `main : cli : openapi_export` → módulos → `core`.
6. **Sin ciclos entre módulos** (`acyclic_siblings`).

**Registrar un módulo nuevo:** al crear `src/turnix_back/<módulo>/`, añádelo a la capa de módulos del contrato «Primer nivel» en `pyproject.toml` (la segunda línea de `layers`, separada por ` : `), p. ej. `"(auth) : services : users : health : workers"`. Si se olvida, `uv run lint-imports` falla con «The following modules are not listed as layers». Los módulos todavía no creados se listan entre paréntesis (capa opcional); al crearlos se pueden dejar así o quitar los paréntesis. El resto de contratos cubren el módulo nuevo sin tocar nada, porque usan comodines. Ningún contrato se relaja ni se añaden `ignore_imports` para hacer pasar código.

## Convenciones

- Código, nombres y mensajes de log en inglés; mensajes de error para el usuario en español (vía claves i18n o textos centralizados).
- Usa los nombres del glosario ([`docs/glossary.md`](../docs/glossary.md)) (`Worker`, `Profile`, `Roster`, `PostShiftRest`...).
- Tipado completo; nada de `Any` salvo frontera justificada.
- Fechas: `date` para días de cuadrante; `datetime` siempre con zona horaria (UTC en BD, `Europe/Madrid` para presentación y cálculo de días).
- Endpoints en plural y kebab-case (`/planning-periods/{id}/solver-runs`); errores con formato `application/problem+json`.
- Todo `422` sale como `application/problem+json` con `title` «Datos no válidos» y una lista `errors` de `{field, message}` en español (vacía si el error no es de un dato concreto). Los errores de validación de entrada los traduce el handler central de `core/errors.py` (`field`: ruta con puntos, sin prefijo para el cuerpo, con `query.`/`path.`/`header.` para parámetros y `body` para el cuerpo completo o un JSON no válido); un `ValidationError` de `core` sale con su mensaje en `detail` y `errors: []`. Cada endpoint con cuerpo o parámetros declara su `422` con `problem_responses(..., ValidationError)`, para que el contrato no muestre el `422` por defecto de FastAPI.
- Configuración solo por variables de entorno; secretos inyectados por Secret Manager.
- Logs estructurados en JSON (compatibles con Cloud Logging), con `service_id` y `request_id`; nunca datos personales sensibles ni tokens.

## Multi-tenant y seguridad

- Toda tabla con datos de un Servicio tiene `service_id NOT NULL` con índice y FK.
- Los repositorios **exigen** el contexto de tenant; no existen consultas "globales" sobre datos de tenant fuera de tareas administrativas explícitas.
- Cada endpoint declara el rol requerido (Superadministrador / Administrador / Trabajador). El Superadministrador (`SuperAdmin`) no pertenece a ningún Servicio: opera en cualquier Servicio con los mismos permisos que su Administrador, indicando el Servicio en la ruta (`/api/v1/services/{service_id}/...`), y es el único que puede crear Servicios y sus Administradores. No hay estado de Servicio elegido en el back ni en el token ([ADR 0002](../docs/adr/0002-autorizacion-bd-servicio-en-ruta.md)). El tenant de cada petición es el `service_id` de la ruta, que el back valida (pertenencia del usuario o rol `SuperAdmin`) antes de cualquier acceso a datos: sin acceso, `404`; con acceso pero sin el rol que exige la operación, `403`. Un Trabajador solo ve sus propios datos personales (peticiones, balance) y el cuadrante **publicado** de su Servicio.
- Endpoints `/internal/*`: solo aceptan el token OIDC de la service account del solver; nunca expuestos al front.
- Cada cambio que añade un endpoint o tabla de tenant añade un test de aislamiento (un usuario de otro Servicio recibe 404/403) y, cuando aplique, que el Superadministrador solo accede a los datos del Servicio de la ruta.

## Reglas de negocio

- La validación de reglas duras (PRD §4.1) del editor manual vive en el `domain.py` de su módulo y es **la autoridad**: el front puede anticipar avisos, pero el back decide.
- El back **nunca** publica un cuadrante que viole una regla dura.
- La publicación es transaccional: consolida contadores anuales por día (L–D + Festivos) y marca el cuadrante como publicado en la misma transacción.
- Los turnos de apoyo de mañana no generan saliente ni computan en equidad.

## Integración con el solver

- Crear `SolverRun` → guardar snapshot de entrada → encolar en Cloud Tasks → responder `202`.
- La entrada se construye conforme a `docs/contracts/solver-input.schema.json` y se valida contra él antes de encolar.
- Los callbacks son idempotentes por `run_id`; ignoran resultados de ejecuciones canceladas o ya finalizadas.
- Tras recibir un resultado, el back lo **re-valida** con sus propias reglas duras antes de guardarlo como borrador.

## Migraciones

- Toda modificación de modelos va con su migración Alembic, revisada a mano (no confiar ciegamente en autogenerate).
- Migraciones compatibles hacia atrás con la versión desplegada (expand/contract); nada de borrar columnas en el mismo cambio que deja de usarlas.

## Comandos

```bash
uv sync                                   # instalar dependencias
docker compose up -d db                   # Postgres local
uv run alembic upgrade head               # aplicar migraciones
uv run fastapi dev src/turnix_back/main.py
uv run ruff check . && uv run ruff format --check .
uv run mypy src
uv run lint-imports                       # arquitectura por módulos (import-linter)
docker compose up -d db-test              # necesario para los tests de integración
uv run pytest                             # unitarios + integración + contrato
uv run pytest tests/unit/scripts          # tests de scripts/ (herramientas falsas, sin GCP)
shellcheck scripts/*.sh                   # lint de los scripts (local; no está en CI)

# Publicación en dev (requiere credenciales y aprobación del humano)
gcloud auth configure-docker europe-southwest1-docker.pkg.dev
bash scripts/deploy-back.sh <project_id> europe-southwest1 [version]   # version por defecto: scripts/back-version.sh
```

## Tests unitarios (obligatorios)

**Ninguna tarea está terminada sin al menos un test unitario que la compruebe.**

- **Herramienta:** `pytest` (+ `pytest-asyncio` para código async).
- **Ubicación:** `tests/unit/`, replicando la ruta de `src/turnix_back/` (p. ej. `src/turnix_back/users/service.py` → `tests/unit/users/test_service.py`; `src/turnix_back/core/config.py` → `tests/unit/core/test_config.py`).
- **Qué cuenta como unitario:** sin base de datos, sin red, sin Firebase ni Cloud Tasks. Se prueba una función o clase aislada; las dependencias de infraestructura (repositorios, cliente de Cloud Tasks, verificador de tokens) se sustituyen por fakes en memoria o `unittest.mock`. Debe ejecutarse en milisegundos.
- **Qué se prueba según la capa:**
  - `domain.py`: la regla de negocio directamente, con datos mínimos (p. ej. una guardia de 17h el día D bloquea al trabajador el D+1; un apoyo de mañana no).
  - `service.py`: el caso de uso con repositorios falsos (p. ej. que publicar consolida los contadores y rechaza un cuadrante con violaciones).
  - `router.py`: el router con `TestClient` y el servicio sustituido por `app.dependency_overrides`, comprobando códigos HTTP, validación y control de rol.
  - Transformaciones de datos (snapshot de entrada del solver, filas de Excel, eventos .ics): a partir de objetos en memoria.
- **Forma del test:** nombre `test_<comportamiento>_<condición>` (p. ej. `test_on_call_shift_blocks_next_day_morning`), estructura *Arrange / Act / Assert*, una expectativa principal por test, datos ficticios con factorías en `tests/factories.py`.
- **Ciclo:** se escribe el test primero, se ve fallar, se implementa y se ve pasar (TDD). Un bug corregido lleva un test que lo reproduce.
- **Comando:** `uv run pytest tests/unit` debe pasar en verde antes de dar la tarea por cerrada; el informe final indica qué tests se añadieron.

## Tests de integración con PostgreSQL en Docker (obligatorios)

Además del unitario, **toda tarea que toque endpoints, repositorios, modelos, migraciones o consultas debe tener al menos un test de integración** que la compruebe contra una base de datos PostgreSQL real levantada en local con Docker. Solo las tareas que se limitan a lógica pura (`domain.py`, transformaciones sin I/O) quedan exentas.

### Infraestructura

- `docker-compose.yml` define un servicio **`db-test`** separado del de desarrollo:
  - imagen `postgres:<versión mayor de Cloud SQL>` (`postgres:17`), fijada y alineada con `arch/`;
  - puerto `5433` en el host (no choca con `db` de desarrollo en `5432`);
  - datos en `tmpfs` (rápido y siempre efímero, sin volúmenes persistentes);
  - `healthcheck` con `pg_isready` para que los tests esperen a que esté lista.
- La conexión se lee de `.env.test` (`TEST_DATABASE_URL=postgresql+pg8000://turnix:turnix@localhost:5433/turnix_test`). Credenciales locales de usar y tirar, nunca reales.

### Cómo se ejecutan

- `tests/integration/conftest.py`:
  - la fixture de sesión `migrated_engine` (de la que dependen `db_session` y todo test con BD) comprueba que `db-test` responde y, si no, **falla** con un mensaje claro (“levanta la base de datos con `docker compose up -d db-test`”) — no se saltan los tests en silencio; los tests de integración solo HTTP que no usan la BD siguen pasando sin ella;
  - `TEST_DATABASE_URL` (entorno o `.env.test`) debe apuntar a `localhost`; si no, la fixture falla;
  - aplica las migraciones reales con `alembic upgrade head` (nunca `metadata.create_all`), de modo que también se prueban las migraciones;
  - cada test se ejecuta dentro de una transacción que se revierte al terminar, para que los tests sean independientes y puedan ejecutarse en cualquier orden;
  - ofrece fixtures para crear datos con las factorías (`service`, `admin_user`, `worker_user`, otro `service` ajeno para pruebas de aislamiento).
- La autenticación se resuelve con un verificador de tokens falso inyectado por `dependency_overrides` (o con el emulador de Firebase Auth); Cloud Tasks se sustituye por un fake que registra las tareas encoladas.
- Las llamadas se hacen a la app real de FastAPI con `httpx.AsyncClient`, atravesando router → servicio → repositorio → PostgreSQL.

### Qué se prueba

- **Endpoints:** el flujo completo HTTP → BD, con el caso feliz y al menos un caso de error (validación, 404, conflicto de regla dura).
- **Aislamiento multi-tenant:** un usuario de otro Servicio no puede leer ni modificar los datos (respuesta 404/403 y BD sin cambios). Obligatorio en toda tabla o endpoint nuevo de tenant.
- **Roles:** un Trabajador recibe 403 en endpoints de Administrador.
- **Persistencia y consultas:** restricciones de BD (únicos, FK, `NOT NULL`), relaciones N:M (trabajador–perfiles) y consultas de saldos anuales.
- **Transacciones:** la publicación consolida los contadores anuales o no cambia nada si falla.
- **Migraciones:** `alembic upgrade head` y `alembic downgrade -1` funcionan sobre una BD vacía (test específico de migraciones).

### Comandos

```bash
docker compose up -d db-test               # levantar la BD de tests
uv run pytest tests/integration            # ejecutar los tests de integración
docker compose down db-test                # apagarla (los datos se pierden, es tmpfs)
```

Los tests de integración se marcan con `@pytest.mark.integration`, de modo que `uv run pytest -m "not integration"` ejecuta solo los rápidos durante el desarrollo; **antes de cerrar una tarea se ejecutan todos**.

## Definición de terminado

- **Al menos un test unitario por tarea**, que falla sin la implementación.
- **Al menos un test de integración contra PostgreSQL en Docker** en toda tarea que toque endpoints, repositorios, modelos, migraciones o consultas, incluidos los casos de error y de aislamiento multi-tenant.
- Implementación conforme a `docs/contracts/openapi.yaml` (test de contrato en verde).
- `ruff`, `mypy --strict`, `lint-imports` (todos los contratos `KEPT`) y `pytest` en verde.
- Migración incluida si hay cambios de esquema.

## Guardrails

- No modificar `docs/contracts/`: si el contrato no encaja, para y repórtalo. Única escritura permitida fuera de `back/`: regenerar `docs/contracts/openapi.yaml` con `uv run python -m turnix_back.openapi_export` cuando un cambio del back modifica el OpenAPI generado; ese fichero no se commitea desde el back (lo commitea la tarea de `docs` del cambio).
- No conectar con bases de datos ni proyectos GCP reales desde tests o desarrollo: los tests de integración usan **solo** el contenedor `db-test` local.
- No sustituir PostgreSQL por SQLite ni por mocks en los tests de integración.
- No guardar contraseñas ni gestionar credenciales propias: la identidad es de Firebase.
- No desactivar la verificación de tokens "para desarrollo"; usa el emulador de Firebase Auth.
- No ejecutar SQL crudo con interpolación de strings.
- No añadir dependencias sin justificarlo en el `design.md` del cambio.
- Los tests de `scripts/` ejecutan los scripts con `git`, `docker` y `gcloud` falsos en un `PATH` temporal: nunca invocan nada real contra Google Cloud. La publicación real con `scripts/deploy-back.sh` solo se ejecuta con aprobación explícita del humano (o desde el workflow `deploy-back.yml` en `main`).
