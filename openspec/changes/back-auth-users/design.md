# Design

## Context

- El back es hoy un esqueleto por capas técnicas (`api/`, `schemas/`, `config.py`) con `GET /health` y `GET /api/v1/ping`, sin base de datos (ver `back/src/turnix_back/`).
- El contrato de autenticación está fijado en `docs/contracts/README.md` (#25) pero aún no está en `openapi.yaml`, que lo genera el back (`openapi_export`) y vigila el hook `pre-commit`.
- La infraestructura de #26 da a la SA del back `roles/cloudsql.client`, `roles/cloudsql.instanceUser` y `roles/firebaseauth.admin`, y las variables `DB_INSTANCE_CONNECTION_NAME`, `DB_NAME` y `DB_USER` ([ADR 0003](../../../docs/adr/0003-acceso-privado-base-de-datos.md)). Los comandos de administración se ejecutan en el job `turnix-<entorno>-back-admin` con la misma imagen y `--args`, que sustituye al `CMD` del contenedor.
- Motivación y alcance: ver `proposal.md`. Requisitos: ver `specs/`.

## Goals / Non-Goals

**Goals:**
- Una norma de estructura del back por módulos, documentada en `back/AGENTS.md` y verificada por máquina en local, `pre-commit` y CI.
- Base de persistencia reutilizable (engine, sesión, Base, migraciones) para los módulos siguientes.
- Normalización de campos en un único sitio.

**Non-Goals:**
- Tablas `services`, `service_memberships` y `workers`, y la dependencia de acceso al Servicio (404/403); solo se fijan aquí las decisiones de modelo que las condicionan (D11).
- Caché de usuarios (reintroduciría retraso de revocación; ADR 0002).
- Ejecutar migraciones automáticamente en el pipeline de despliegue.

## Decisions

### D1. Estructura por módulos de dominio (package by feature)

Se mantiene el paquete `src/turnix_back/` (lo usan `pyproject.toml`, Dockerfile, hook y `AGENTS.md`). Estructura normativa, que se copia a `back/AGENTS.md`:

```
src/turnix_back/
├── main.py            # create_app: middlewares, handlers de errores, registro de los routers de cada módulo
├── cli.py             # punto de entrada CLI (`turnix-back` / `python -m turnix_back.cli`): registra los cli.py de los módulos
├── openapi_export.py
├── core/              # transversal; no importa ningún módulo
│   ├── config.py        Settings (pydantic-settings)
│   ├── database.py      engine, sesión por petición y session_scope() para CLI, Base declarativa, mixins (id UUID, timestamps)
│   ├── security.py      Protocol TokenVerifier + implementación firebase-admin (verificación local del ID token)
│   ├── firebase.py      Protocol IdentityProvider + implementación Admin SDK (buscar/crear cuenta, enlace de contraseña)
│   ├── errors.py        excepciones base (NotFoundError, UnauthorizedError, ForbiddenError, ConflictError, ValidationError) y handler problem+json
│   ├── normalization.py reglas de normalización (única definición)
│   ├── types.py         tipos Pydantic (Email, PersonName) y de columna SQLAlchemy (EmailType, PersonNameType) sobre normalization
│   └── logging.py       logs JSON con request_id
├── auth/              # (futuro) autorización por Servicio: require_service_role (404/403); importa users, nunca al revés
├── health/            # router.py, schemas.py   (GET /health, GET /api/v1/ping)
└── users/             # router.py, service.py, _repository.py, _models.py, schemas.py, exceptions.py, dependencies.py (get_current_user), cli.py
```

Reglas (van a `back/AGENTS.md`):
- Un módulo por concepto del glosario, nombre en inglés, plural, snake_case. El futuro módulo del tenant es `services/` con su `service.py`, sin excepciones.
- Ficheros de nombre fijo; los opcionales (`domain.py`, `dependencies.py`, `cli.py`, `internal_router.py`) solo si hacen falta. Un fichero que crece pasa a paquete con el mismo nombre.
- `router`: valida con `schemas`, declara el rol, llama al `service`; no toca sesión ni `_repository`. `service`: casos de uso y transacción (commit/rollback). `_repository`: consultas, sin commit ni reglas. `domain.py`: puro. `exceptions.py` hereda de `core/errors.py`; el mapeo a HTTP es central en `main.py` (los routers no hacen `try/except`).
- `dependencies.py` compone `sesión → _repository → service` para FastAPI; `cli.py` usa la misma composición con `core.database.session_scope()`.
- Entre módulos solo se usa `service.py`, `schemas.py`, `exceptions.py` y `dependencies.py` de otro (este último, para que un router reutilice dependencias como `auth.dependencies.get_current_user`; regla general, sin excepción por módulo). Los modelos se relacionan por FK y `relationship("Nombre")` en cadena.
- Módulos de plataforma (sin `service_id`): `users` y, en el futuro, `services`. El resto son de tenant: tablas con `service_id`, `_repository` con `service_id` obligatorio en cada método, routers bajo `/api/v1/services/{service_id}/...`.
- Tests espejo: `tests/unit/<módulo>/test_<fichero>.py`, `tests/integration/<módulo>/test_<fichero>.py`.
- Se corrige la mención a un «Servicio activo elegido» por el `SuperAdmin`: el Servicio va en la ruta (ADR 0002).

Alternativa descartada: mantener capas técnicas (`api/`, `services/`, `repositories/`…). Dispersa cada concepto en seis carpetas y choca con el nombre `Service` del glosario.

### D2. Módulos privados para `_repository` y `_models`

El guion bajo hace que el contrato `private_modules` de import-linter proteja todos los módulos, presentes y futuros, con un solo bloque y sin mantenimiento. `alembic/env.py` importa los `_models` de cada módulo; queda fuera del grafo de `turnix_back` y no rompe el contrato. En ejecución, los modelos se cargan porque cada `_repository` importa los suyos y `main.py`/`cli.py` importan todos los módulos.

Alternativa descartada: un contrato `protected` por módulo; si se olvida al crear un módulo, queda sin proteger en silencio.

### D3. Contratos de import-linter

Configuración en `[tool.importlinter]` de `back/pyproject.toml`, `root_package = turnix_back`. Contratos (verificados con import-linter 2.18 en un paquete de prueba):

1. `layers` con `containers = turnix_back.*`, todos opcionales: `(router) | (cli)` → `(dependencies)` → `(service)` → `(domain) | (_repository)` → `(_models)` → `(schemas) | (exceptions)`.
2. `forbidden`: `turnix_back.*.router` no importa `turnix_back.*._repository`, `turnix_back.*._models` ni `turnix_back.core.database`, con `allow_indirect_imports = true` (sin ello rompería el camino legítimo router → service → repository; `layers` no detecta saltos de capa).
3. `forbidden`: `turnix_back.*.domain` no importa `_repository`, `_models` ni `core.database`.
4. `private_modules` (D2).
5. `layers` de primer nivel con `containers = turnix_back` y `exhaustive = true`: `main : cli : openapi_export` → módulos (`users : health`, no independientes; `auth` se añadirá con la autorización por Servicio) → `core`. `exhaustive` obliga a declarar cada módulo nuevo: si se olvida, `lint-imports` falla (no en silencio). Garantiza que `core` no importa módulos.
6. `acyclic_siblings` sobre `turnix_back`: sin ciclos entre módulos.

El agente puede ajustar la sintaxis exacta si la versión lo exige, sin relajar ninguna regla. Verificación: cada contrato se rompe a propósito con una importación temporal y se ve `BROKEN`.

### D4. Normalización en un único sitio

`core/normalization.py` tiene las funciones puras `normalize_email` (minúsculas + eliminar todo carácter `str.isspace()`, incluidos tabuladores y espacios no separables, y validar el formato con `email-validator` sin comprobar DNS) y `normalize_name` (`strip()`; vacío → error). Nadie más reimplementa estas reglas:
- `core/types.py` define `Email` y `PersonName` (`Annotated[str, BeforeValidator(...)]`) para `schemas` y argumentos del CLI, y los `TypeDecorator` `EmailType` y `PersonNameType`, que normalizan en `process_bind_param`. Así se normalizan las escrituras y también los parámetros de búsqueda (`WHERE email = :x`).
- Los errores de normalización son `ValidationError` de `core/errors.py` (422 en API, código ≠ 0 en CLI).

No se añade un test genérico que vigile el uso de estos tipos (decisión del humano): es una regla de esta issue, cubierta por los tests de `users`.

### D5. Persistencia síncrona con pg8000

SQLAlchemy 2.x síncrono y driver `pg8000`, también en local y tests, para usar el mismo dialecto en todas partes. El Cloud SQL Python Connector solo admite `pg8000` (síncrono) y `asyncpg`; no admite `psycopg`, que preveía `back/AGENTS.md` (se actualiza). Sync en vez de async: FastAPI ejecuta las dependencias síncronas en un threadpool, el volumen es bajo y el código y los tests son más simples.

`core/database.py` crea el engine según la configuración: si existe `DB_INSTANCE_CONNECTION_NAME`, usa el connector (`ip_type=PRIVATE`, `enable_iam_auth=True`, `DB_USER`, `DB_NAME`, sin contraseña); si no, `DATABASE_URL` (`postgresql+pg8000://...`) para Docker local. Sesión por petición con dependencia generadora; el `service` hace commit.

### D6. Tabla `users`

| Columna | Tipo | Restricciones |
|---|---|---|
| `id` | `uuid` | PK, generado por la aplicación (`uuid4`) |
| `firebase_uid` | `text` | NOT NULL, UNIQUE |
| `email` | `text` (`EmailType`) | NOT NULL, UNIQUE |
| `name` | `text` (`PersonNameType`) | NOT NULL |
| `is_super_admin` | `boolean` | NOT NULL, DEFAULT false |
| `is_active` | `boolean` | NOT NULL, DEFAULT true |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL, UTC |

La BD es la fuente de verdad del email; el back no lee el email del token para autorizar. Desactivar es global (`is_active`); retirar el acceso a un Servicio será cosa de la pertenencia (D11). Migración Alembic escrita y revisada a mano.

### D7. Autenticación: 401 y 403

`core/security.py`: `TokenVerifier.verify(token) -> VerifiedToken(uid)` con `firebase_admin.auth.verify_id_token` (verificación local; sin `check_revoked`, que llamaría a Firebase en cada petición: la revocación inmediata la da `is_active` en la BD). Cualquier error de verificación → `UnauthorizedError`.

`users/dependencies.py`: `get_current_user` usa `HTTPBearer(auto_error=False, scheme_name="bearerAuth")`; sin cabecera o token inválido → 401 con `WWW-Authenticate: Bearer`; uid sin fila o `is_active = false` → 403. Se aplica por endpoint (o por router de módulo), no al router `/api/v1` completo, porque `/api/v1/ping` es pública. Errores en `application/problem+json` con `title` en español.

**Ubicación de `get_current_user` (decisión del humano durante la implementación).** Vive en `users/dependencies.py` y el resto de módulos lo usan desde ahí (está permitido usar el `dependencies.py` de otro módulo). Ponerlo en `auth/` creaba un ciclo `users` ↔ `auth` (el router de `/me` está en `users` y la dependencia necesita consultar `users`), que rompe el contrato «Sin ciclos entre módulos». El módulo `auth/` no se crea en este cambio: llegará con la autorización por Servicio (404/403) e importará `users` sin ciclo.

### D8. Comando `create-superadmin`

- `cli.py` (raíz) con `argparse` (sin dependencias) registra los subcomandos de cada `cli.py` de módulo; script de consola `turnix-back` en `[project.scripts]` (equivale a `python -m turnix_back.cli`).
- `users/service.create_superadmin(email, name)`: normaliza y valida antes de cualquier efecto → `IdentityProvider.get_or_create_user(email, name)` (busca por email; si no existe, la crea sin contraseña) → upsert en BD por email (crea con el uid de Firebase o pone `is_super_admin = true` sin tocar uid, nombre ni estado; si está desactivado, avisa) → `IdentityProvider.generate_password_link(email)`.
- Si una fila existe con ese email pero distinto uid que la cuenta de Firebase, falla con un error explícito y no modifica nada (incoherencia que debe revisar un humano).
- La salida imprime el enlace y nunca contraseñas ni tokens; no existe opción `--password`.
- En el job: `gcloud run jobs execute turnix-<env>-back-admin --args="turnix-back,create-superadmin,--email,...,--name,..."`. Migraciones: `--args="alembic,upgrade,head"`; el Dockerfile copia `alembic.ini` y `alembic/` a `/app`.

### D9. Contrato

`API_CONTRACT_VERSION` pasa a `0.2.0` (endpoint nuevo, compatible). `GET /api/v1/me` → `operationId` `getMe`, `MeResponse {name, email, is_super_admin}`, respuestas `401`/`403` declaradas. El back genera `openapi.yaml`; la regeneración la commitea el grupo `docs`.

### D10. Comprobación de arquitectura en el hook y en CI

- `.githooks/pre-commit`: tras la comprobación del contrato, si el commit toca `back/`, ejecuta `uv run --frozen lint-imports` desde `back/`; si falla, rechaza con el mensaje «ejecuta `cd back && uv run lint-imports`». Misma condición de `uv` en el `PATH` que hoy. Un commit que solo toca `docs/contracts/openapi.yaml` ejecuta el contrato pero no `lint-imports`.
- `.github/workflows/back-checks.yml` (agente `arch`): paso `Arquitectura (import-linter)` con `uv run lint-imports`, después de `mypy` y antes de `pytest`.

### D11. Decisiones de modelo para la issue de alta de servicios (no se implementan aquí)

Acordadas con el humano para que `users` nazca compatible:
- `services(id uuid, name, is_active, timestamps)`; `service_id` en rutas es UUID (opaco, no da pistas para el 404).
- `service_memberships(user_id, service_id, role enum('admin','worker'), is_active, created_at)`, PK `(user_id, service_id)`. Una persona puede pertenecer a varios Servicios. El rol `admin` incluye los permisos de trabajador.
- `workers` es una tabla de dominio separada de las pertenencias (`service_id`, `user_id` NULL-able): un trabajador puede estar en plantilla sin cuenta.
- Estado de usuario: booleano `is_active` (sin estado `invited`).

### D12. Dependencias nuevas

| Dependencia | Motivo |
|---|---|
| `sqlalchemy` | ORM/Core previsto en `back/AGENTS.md`. |
| `alembic` | Migraciones previstas en `back/AGENTS.md`. |
| `pg8000` | Único driver síncrono que admite el Cloud SQL Python Connector (D5). |
| `cloud-sql-python-connector` | Conexión privada con IAM y sin contraseña (ADR 0003). |
| `firebase-admin` | Verificar ID tokens y gestionar cuentas (ADR 0002). |
| `email-validator` (vía `pydantic[email]`) | Validación de formato del email (D4), estándar del ecosistema Pydantic. |
| `firebase-admin` sin tipos | Se añade `[[tool.mypy.overrides]]` con `ignore_missing_imports` solo para `firebase_admin.*` (aceptado por el humano); el código propio sigue con `mypy --strict`. |
| `import-linter` (dev) | Comprobación de arquitectura (D3); solo en desarrollo, hook y CI. |

## Risks / Trade-offs

- [Una consulta a la BD por petición autenticada] → Aceptado en el ADR 0002; índice único sobre `firebase_uid`.
- [`exhaustive = true` obliga a tocar `pyproject.toml` al crear cada módulo] → Es deliberado: el fallo es explícito y lo indica `back/AGENTS.md`.
- [La migración de la estructura rompe imports de tests y del hook] → Se hace en una tarea aislada con todos los tests y `openapi_export --check` en verde antes de seguir.
- [Los tests no pueden llamar a Firebase real] → `TokenVerifier` e `IdentityProvider` son Protocols con fakes en tests unitarios e integración; la verificación real queda para el humano en `dev`.
- [El enlace de contraseña queda en Cloud Logging] → Ya documentado en la guía (permisos de logs limitados; alternativa «¿Has olvidado tu contraseña?»).
- [Cambio de driver previsto (`psycopg` → `pg8000`)] → Se actualiza `back/AGENTS.md` en el mismo cambio.

## Migration Plan

1. Merge en `develop` y, con la release, despliegue de la imagen en `dev` por el pipeline existente.
2. El humano actualiza la imagen del job (`gcloud run jobs update --image`), ejecuta `alembic upgrade head` y después `create-superadmin` en el job, siguiendo las guías.
3. Rollback: la migración inicial tiene `downgrade` (borra `users`); el back anterior no usa la BD.
