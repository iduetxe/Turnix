# AGENTS.md — back/

Lee primero el [`AGENTS.md` de la raíz](../AGENTS.md). Este fichero define cómo se programa el backend y sus guardrails propios. Solo modificas ficheros dentro de `back/`.

## Propósito

API REST de Turnix desplegada en **Cloud Run**. Es la autoridad sobre los datos y las reglas de negocio: configuración del servicio, plantilla, periodos, peticiones, validación en tiempo real del editor manual, publicación y consolidación del histórico anual, exportaciones y orquestación del solver vía **Cloud Tasks**. Persiste en **Cloud SQL (PostgreSQL)**.

## Stack

- Python **3.12**, gestor de dependencias **uv** (`pyproject.toml` + `uv.lock`).
- **FastAPI** + **Pydantic v2** (esquemas de entrada/salida).
- **SQLAlchemy 2.x** (estilo tipado, `Mapped[...]`) + **Alembic** para migraciones; driver `psycopg` 3.
- **firebase-admin** para verificar ID tokens.
- **google-cloud-tasks** para encolar ejecuciones del solver.
- Exportaciones: `openpyxl` (Excel), `csv` estándar, `icalendar` (.ics); librería de PDF a decidir en el primer cambio que lo requiera (ADR).
- Calidad: **ruff** (lint + format), **mypy --strict**, **pytest** (+ `pytest-asyncio`, `httpx`).
- Tests de integración contra **PostgreSQL en Docker** (`docker compose`), con la misma versión mayor que Cloud SQL.

## Estructura

```
back/
├── pyproject.toml
├── Dockerfile
├── docker-compose.yml        ← servicios `db` (desarrollo) y `db-test` (tests de integración)
├── .env.test                 ← variables de conexión a `db-test` (sin secretos reales)
├── alembic/                  ← migraciones
├── scripts/                  ← publicación en Cloud Run (no entran en la imagen; design D8 de back-deploy-pipeline)
│   ├── back-version.sh       ← versión publicada: <version de [project] en pyproject.toml>-<sha7>
│   └── deploy-back.sh        ← docker build + push → gcloud run services update
├── src/turnix_back/
│   ├── main.py               ← creación de la app FastAPI
│   ├── config.py             ← settings desde variables de entorno (pydantic-settings)
│   ├── api/                  ← routers HTTP (delgados: validan, llaman a servicios, mapean errores)
│   │   └── internal/         ← endpoints /internal/* para callbacks del solver
│   ├── auth/                 ← verificación de tokens, contexto de usuario, roles y tenant
│   ├── domain/               ← reglas de negocio puras (sin I/O): validación de reglas duras, equidad, cuotas
│   ├── services/             ← casos de uso; orquestan dominio + repositorios
│   ├── repositories/         ← acceso a datos; siempre reciben el tenant
│   ├── models/               ← modelos SQLAlchemy
│   ├── schemas/              ← modelos Pydantic de la API (alineados con openapi.yaml)
│   ├── solver_client/        ← construcción del snapshot de entrada y encolado en Cloud Tasks
│   └── exports/              ← PDF, Excel/CSV, ICS
└── tests/
    ├── unit/                 ← dominio y servicios sin BD
    │   └── scripts/          ← tests de scripts/ con git, docker y gcloud falsos (sin GCP)
    ├── integration/          ← API + Postgres real
    └── contract/             ← conformidad con docs/contracts/
```

Dependencias permitidas entre capas: `api → services → (domain, repositories, solver_client, exports)`; `domain` no importa nada de infraestructura.

## Convenciones

- Código, nombres y mensajes de log en inglés; mensajes de error para el usuario en español (vía claves i18n o textos centralizados).
- Usa los nombres del glosario ([`docs/glossary.md`](../docs/glossary.md)) (`Worker`, `Profile`, `Roster`, `PostShiftRest`...).
- Tipado completo; nada de `Any` salvo frontera justificada.
- Fechas: `date` para días de cuadrante; `datetime` siempre con zona horaria (UTC en BD, `Europe/Madrid` para presentación y cálculo de días).
- Endpoints en plural y kebab-case (`/planning-periods/{id}/solver-runs`); errores con formato `application/problem+json`.
- Configuración solo por variables de entorno; secretos inyectados por Secret Manager.
- Logs estructurados en JSON (compatibles con Cloud Logging), con `service_id` y `request_id`; nunca datos personales sensibles ni tokens.

## Multi-tenant y seguridad

- Toda tabla con datos de un Servicio tiene `service_id NOT NULL` con índice y FK.
- Los repositorios **exigen** el contexto de tenant; no existen consultas "globales" sobre datos de tenant fuera de tareas administrativas explícitas.
- Cada endpoint declara el rol requerido (Superadministrador / Administrador / Trabajador). El Superadministrador (`SuperAdmin`) no pertenece a ningún Servicio: opera sobre el Servicio activo que haya elegido, con los mismos permisos que su Administrador, y es el único que puede crear Servicios y sus Administradores. El tenant de cada petición se resuelve siempre en el back (pertenencia o Servicio activo validado), nunca a partir de un `service_id` sin validar enviado por el cliente. Un Trabajador solo ve sus propios datos personales (peticiones, balance) y el cuadrante **publicado** de su Servicio.
- Endpoints `/internal/*`: solo aceptan el token OIDC de la service account del solver; nunca expuestos al front.
- Cada cambio que añade un endpoint o tabla de tenant añade un test de aislamiento (un usuario de otro Servicio recibe 404/403) y, cuando aplique, que el Superadministrador solo accede a los datos de su Servicio activo.

## Reglas de negocio

- La validación de reglas duras (PRD §4.1) del editor manual vive en `domain/` y es **la autoridad**: el front puede anticipar avisos, pero el back decide.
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
- **Ubicación:** `tests/unit/`, replicando la ruta de `src/turnix_back/` (p. ej. `src/turnix_back/domain/post_shift_rest.py` → `tests/unit/domain/test_post_shift_rest.py`).
- **Qué cuenta como unitario:** sin base de datos, sin red, sin Firebase ni Cloud Tasks. Se prueba una función o clase aislada; las dependencias de infraestructura (repositorios, cliente de Cloud Tasks, verificador de tokens) se sustituyen por fakes en memoria o `unittest.mock`. Debe ejecutarse en milisegundos.
- **Qué se prueba según la capa:**
  - `domain/`: la regla de negocio directamente, con datos mínimos (p. ej. una guardia de 17h el día D bloquea al trabajador el D+1; un apoyo de mañana no).
  - `services/`: el caso de uso con repositorios falsos (p. ej. que publicar consolida los contadores y rechaza un cuadrante con violaciones).
  - `api/`: el router con `TestClient` y el servicio sustituido por `app.dependency_overrides`, comprobando códigos HTTP, validación y control de rol.
  - `solver_client/` y `exports/`: la transformación de datos (snapshot de entrada, filas de Excel, eventos .ics) a partir de objetos en memoria.
- **Forma del test:** nombre `test_<comportamiento>_<condición>` (p. ej. `test_on_call_shift_blocks_next_day_morning`), estructura *Arrange / Act / Assert*, una expectativa principal por test, datos ficticios con factorías en `tests/factories.py`.
- **Ciclo:** se escribe el test primero, se ve fallar, se implementa y se ve pasar (TDD). Un bug corregido lleva un test que lo reproduce.
- **Comando:** `uv run pytest tests/unit` debe pasar en verde antes de dar la tarea por cerrada; el informe final indica qué tests se añadieron.

## Tests de integración con PostgreSQL en Docker (obligatorios)

Además del unitario, **toda tarea que toque endpoints, repositorios, modelos, migraciones o consultas debe tener al menos un test de integración** que la compruebe contra una base de datos PostgreSQL real levantada en local con Docker. Solo las tareas que se limitan a lógica pura (`domain/`, transformaciones sin I/O) quedan exentas.

### Infraestructura

- `docker-compose.yml` define un servicio **`db-test`** separado del de desarrollo:
  - imagen `postgres:<versión mayor de Cloud SQL>` (p. ej. `postgres:16`), fijada y alineada con `arch/`;
  - puerto `5433` en el host (no choca con `db` de desarrollo en `5432`);
  - datos en `tmpfs` (rápido y siempre efímero, sin volúmenes persistentes);
  - `healthcheck` con `pg_isready` para que los tests esperen a que esté lista.
- La conexión se lee de `.env.test` (`TEST_DATABASE_URL=postgresql+psycopg://turnix:turnix@localhost:5433/turnix_test`). Credenciales locales de usar y tirar, nunca reales.

### Cómo se ejecutan

- `tests/integration/conftest.py`:
  - al inicio de la sesión comprueba que `db-test` responde y, si no, **falla** con un mensaje claro (“levanta la base de datos con `docker compose up -d db-test`”) — no se saltan los tests en silencio;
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
- `ruff`, `mypy --strict` y `pytest` en verde.
- Migración incluida si hay cambios de esquema.

## Guardrails

- No modificar `docs/contracts/`: si el contrato no encaja, para y repórtalo.
- No conectar con bases de datos ni proyectos GCP reales desde tests o desarrollo: los tests de integración usan **solo** el contenedor `db-test` local.
- No sustituir PostgreSQL por SQLite ni por mocks en los tests de integración.
- No guardar contraseñas ni gestionar credenciales propias: la identidad es de Firebase.
- No desactivar la verificación de tokens "para desarrollo"; usa el emulador de Firebase Auth.
- No ejecutar SQL crudo con interpolación de strings.
- No añadir dependencias sin justificarlo en el `design.md` del cambio.
- Los tests de `scripts/` ejecutan los scripts con `git`, `docker` y `gcloud` falsos en un `PATH` temporal: nunca invocan nada real contra Google Cloud. La publicación real con `scripts/deploy-back.sh` solo se ejecuta con aprobación explícita del humano (o desde el workflow `deploy-back.yml` en `main`).
