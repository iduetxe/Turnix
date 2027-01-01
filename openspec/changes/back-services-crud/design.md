# Design

## Context

Motivación y alcance en [`proposal.md`](proposal.md). Estado actual del back (rama `develop`, versión `0.4.0`):

- Módulos `health/` y `users/` con la estructura por módulos de `back/AGENTS.md`, comprobada con `import-linter`. El módulo `services/` está previsto como módulo de plataforma pero no existe.
- Una sola tabla, `users` (migración `3f2a9c1d7b4e`). No hay `services` ni `service_memberships`.
- `users/dependencies.py` ofrece `get_current_user` (`401`/`403`). No hay ninguna dependencia que exija `SuperAdmin`.
- `core/errors.py` mapea los `AppError` a `application/problem+json` con el esquema `ProblemDetails`, que va incrustado en las respuestas `401` y `403` de `GET /api/v1/me` del contrato. Los errores de validación de entrada (`RequestValidationError`) no pasan por ahí: salen con el formato por defecto de FastAPI (`{"detail": [...]}`, mensajes en inglés).
- El contrato `docs/contracts/openapi.yaml` (`0.2.0`) lo genera el back; el front comprueba que su cliente `schema.gen.ts` coincide con él (`pnpm check:api`).
- `alembic/env.py` importa solo los `_models` de todos los módulos (`import_all_models()`): un módulo nuevo no necesita tocarlo.
- El modelo de datos de Servicios y pertenencias quedó acordado con el humano en el design D11 de `back-auth-users`. Aquí se implementa.

Las decisiones del humano durante la planificación y tras la revisión adversarial están en `proposal.md`.

## Goals / Non-Goals

**Goals:**

- Módulo `services/` conforme a la norma de `back/AGENTS.md`, sin relajar ningún contrato de `import-linter`.
- Que el filtro por pertenencia del listado viva en una sola consulta del repositorio, cubierta por tests de aislamiento.
- Un único formato de `422` para todo el API, declarado en el contrato, sin cambiar el esquema de los `401`/`403` ya publicados.

**Non-Goals:**

- Casos de uso que creen o modifiquen pertenencias (los tests las crean directamente en la BD).
- El módulo `auth/` y la autorización por `service_id` en la ruta.
- Paginación, búsqueda o filtros en el listado.
- Traducir todos los mensajes de validación de Pydantic: solo los previstos en D5.

## Decisions

### D1. Rutas y formas de los datos

| Operación | `operationId` | Rol | Respuestas |
|---|---|---|---|
| `POST /api/v1/services` | `createService` | `SuperAdmin` | `201`, `401`, `403`, `422` |
| `GET /api/v1/services` | `listServices` | cualquier usuario activo | `200`, `401`, `403` |

- `ServiceCreate {name}` → `ServiceResponse {id: uuid, name: string, created_at: datetime}`.
- `ServiceListResponse {items: ServiceResponse[]}`. Se envuelve en un objeto, en lugar de devolver un array, para poder añadir campos (p. ej. paginación) sin romper el contrato.
- Un solo endpoint de listado para todos los roles: #44 pide «todos los servicios a los que tengo acceso». Alternativa descartada: `GET /api/v1/me/services` para usuarios y `GET /api/v1/services` para el superadministrador; obliga al front a elegir ruta según el rol sin aportar nada.
- `created_at` se serializa en UTC con sufijo `Z` (lo que hace Pydantic con un `datetime` con zona UTC).
- `API_CONTRACT_VERSION` pasa a `0.3.0` (operaciones nuevas). Las respuestas `401`/`403` de `GET /api/v1/me` no cambian: el `422` usa un esquema aparte (D5).

### D2. Modelo de datos (implementa D11 de `back-auth-users`)

`services`

| Columna | Tipo | Restricciones |
|---|---|---|
| `id` | `uuid` | PK |
| `name` | `text` | NOT NULL, sin UNIQUE |
| `is_active` | `boolean` | NOT NULL, DEFAULT true |
| `created_at`, `updated_at` | `timestamptz` | NOT NULL, UTC |

`service_memberships`

| Columna | Tipo | Restricciones |
|---|---|---|
| `user_id` | `uuid` | NOT NULL, FK → `users.id` |
| `service_id` | `uuid` | NOT NULL, FK → `services.id`, con índice |
| `role` | `text` | NOT NULL, CHECK `role IN ('admin', 'worker')` |
| `is_active` | `boolean` | NOT NULL, DEFAULT true |
| `created_at` | `timestamptz` | NOT NULL, UTC |

- PK `(user_id, service_id)`: como máximo una pertenencia por usuario y Servicio.
- El rol es un `StrEnum` `ServiceRole` (`admin`, `worker`) guardado como `text` con CHECK, no como tipo `ENUM` nativo de PostgreSQL. Motivo: añadir o retirar un valor de un `ENUM` nativo complica las migraciones expand/contract; un CHECK se cambia con una migración normal. D11 decía «enum»: se mantiene la restricción de valores, cambia solo cómo se guarda (supuesto listado en la propuesta).
- `ServiceRole` se define en `services/schemas.py`, la capa más baja del módulo, para que `_models.py` pueda importarlo y otros módulos puedan usarlo sin tocar `_models` (privado). El rol `worker` es un rol de acceso de un Usuario; no es la entidad `Worker` (miembro de la plantilla), que llegará en otro cambio. El glosario lo deja escrito.
- `ServiceMembership` referencia `users.id` con `ForeignKey("users.id")`, sin importar el modelo `User` (regla entre módulos).
- Sin borrado físico en este cambio; las FK quedan con el comportamiento por defecto (impiden borrar un usuario o un Servicio con pertenencias).
- Migración Alembic nueva, escrita y revisada a mano, con `down_revision = "3f2a9c1d7b4e"`. Solo crea tablas: compatible con la versión desplegada. `alembic/env.py` no se toca.

### D3. Nombre del Servicio

Regla nueva `normalize_service_name` en `core/normalization.py` (única definición). Pasos, en este orden:

1. Quitar los espacios de los extremos.
2. Vacío → `ValidationError("El nombre no puede estar vacío.")` (mismo texto que `EMPTY_NAME_MESSAGE`).
3. Algún carácter de categoría Unicode `Cc` (control: `\u0000`, salto de línea, tabulador) o `Cf` (formato invisible: `​`) → `ValidationError("El nombre contiene caracteres no permitidos.")`. Evita nombres invisibles y el error de PostgreSQL ante `\u0000` en una columna `text`.
4. Más de 100 caracteres → `ValidationError("El nombre no puede superar los 100 caracteres.")`.

- Tipos en `core/types.py`: `ServiceName` (Pydantic) y `ServiceNameType` (columna), con el mismo patrón que `PersonName`/`PersonNameType`.
- No se reutiliza `normalize_name`: es la regla del nombre de una persona y no tiene estas restricciones. Cambiarla afectaría a `users`.
- Sin unicidad (decisión del humano). No hay `409` en el alta.

### D4. Módulo `services/` y autorización

- Ficheros: `router.py`, `dependencies.py`, `service.py`, `_repository.py`, `_models.py`, `schemas.py`. No hace falta `exceptions.py` ni `domain.py`.
- Se registra en el contrato «Primer nivel» de `import-linter`: `"(auth) : services : users : health"`. `services` importa `users.dependencies` y `users.schemas`; `users` nunca importa `services`.
- `services` es módulo de plataforma: sus métodos de repositorio no reciben `service_id`. El aislamiento del listado lo da el filtro por `user_id` (D6).
- **Rol `SuperAdmin`**: nueva dependencia `get_current_super_admin` en `users/dependencies.py` (con su alias `SuperAdminDep`), construida sobre `get_current_user`. Si el usuario no es superadministrador lanza `SuperAdminRequiredError` (`ForbiddenError`, en `users/exceptions.py`) con `detail` «Esta operación está reservada a superadministradores.». El router de `services` declara el rol usando esa dependencia.
  - Vive en `users/` porque `is_super_admin` es un dato del usuario y la usarán más módulos. El futuro `auth/` se ocupará del acceso por Servicio.
- **Casos de uso** en `services/service.py`. Devuelven esquemas, nunca modelos (el router no puede tocar `_models`):
  - `create_service(name) -> ServiceResponse`: crea el Servicio, hace commit y devuelve sus datos.
  - `list_services(user: CurrentUser) -> list[ServiceResponse]`: si `user.is_super_admin`, todos los Servicios activos; si no, los del usuario. Es la única decisión de negocio del módulo y se prueba con un repositorio falso.
- **Repositorio**: `add(service)` (añade y hace `flush`, sin commit), `list_active()` y `list_active_for_user(user_id)`. Las dos consultas ordenan por `lower(name)`, `created_at`, `id`.
  - El orden alfabético con tildes depende de la colación por defecto de la BD (`en_US.UTF-8` en la imagen `postgres:17` de `db-test` y en Cloud SQL), que coloca `Área` antes de `Pediatría`. Lo comprueba un test de integración. Si en `db-test` no se cumple, el agente se detiene y lo reporta (alternativa a valorar: colación ICU explícita en el `ORDER BY`).
- El repositorio falso de los tests (`FakeServiceRepository.add`) simula el `flush`: asigna `id` y `created_at` si faltan, porque los valores por defecto de los mixins solo se aplican al persistir.

### D5. `422` en `application/problem+json`

- **Forma**: `type` `about:blank`, `title` `Datos no válidos`, `status` `422`, `detail` y `errors: [{field, message}]`. Todo `422` lleva `errors` (decisión del humano):
  - Validación de entrada (`RequestValidationError`): `detail` «Revisa los datos enviados.» y un elemento de `errors` por dato rechazado.
  - `ValidationError` de `core` lanzado por un caso de uso: `detail` con su mensaje y `errors: []`.
- **Esquema aparte**: `ValidationProblemDetails` (los campos de `ProblemDetails` más `errors`, obligatorio) con elementos `FieldError {field, message}`. `ProblemDetails` no se toca, así que los `401`/`403` ya publicados en el contrato no cambian.
- **`field`**: la ruta del dato (`loc` de Pydantic) unida con puntos.
  - Cuerpo: sin el prefijo `body` (`name`, `items.0.name`).
  - Parámetros: con prefijo `query.`, `path.` o `header.`.
  - Cuerpo que no es JSON válido (`json_invalid`, cuya `loc` trae la posición del error) o error del cuerpo completo: `body`.
- **`message`**, siempre en español, con textos centralizados en `core/errors.py`:

  | Error de Pydantic | `message` |
  |---|---|
  | `value_error` cuyo origen es un `ValidationError` de `core` (p. ej. las reglas de `core/normalization.py`) | El mensaje de esa excepción, sin el prefijo `Value error,` |
  | `missing` | `Este campo es obligatorio.` |
  | `json_invalid` | `El cuerpo no es un JSON válido.` |
  | Cualquier otro | `El valor no es válido.` |

- **Contrato**: los endpoints con cuerpo o parámetros declaran el `422` con `problem_responses(...)`. Al declararlo explícitamente, FastAPI deja de añadir su `422` por defecto y los esquemas `HTTPValidationError`/`ValidationError` desaparecen del OpenAPI.
  - El esquema de `ValidationProblemDetails` tiene un modelo anidado (`FieldError`). Incrustar tal cual `model_json_schema()` dejaría un `$ref` a `#/$defs/FieldError` que no resuelve en el documento OpenAPI. El esquema se emite sin `$defs`: en línea y sin referencias, o registrado en `components.schemas` y referenciado desde ahí. Un test comprueba que el OpenAPI no contiene `#/$defs/`.
- **Orden `401` → `403` → `422`** (decisión del humano): con JSON bien formado, FastAPI resuelve primero las dependencias de autenticación y rol, y solo después valida el cuerpo. Un cuerpo que no es JSON válido falla al leerlo, antes de las dependencias, y recibe `422` aunque no haya token. Se acepta y se documenta: esa respuesta no lee la BD ni revela nada. Alternativa descartada: leer y validar el cuerpo a mano después de autorizar, en cada endpoint con cuerpo.
- Alternativas descartadas:
  - Dejar el formato de FastAPI: dos formatos de error para el front y mensajes en inglés.
  - Añadir `errors` a `ProblemDetails`: cambia el esquema de los `401`/`403` del contrato y deja `errors` como opcional para el front.
  - Traducir todos los tipos de error de Pydantic: trabajo sin uso hoy; la tabla se amplía cuando un endpoint lo necesite.
- No cambia los errores del framework que no son `422` (`404` de ruta inexistente, `405`): fuera de alcance.

### D6. Aislamiento multi-tenant

- `services` y `service_memberships` no son tablas de datos de un Servicio (no llevan `service_id` de tenant): son el catálogo de tenants y quién accede a cada uno.
- El listado es el único punto de este cambio que cruza usuarios y Servicios. Un usuario que no es superadministrador solo recibe los Servicios con `service_memberships.user_id = <su id>`, `service_memberships.is_active` y `services.is_active`. El `user_id` sale siempre del usuario autenticado resuelto en la BD, nunca de un parámetro de la petición.
- Tests de aislamiento obligatorios (integración, PostgreSQL real): Servicio ajeno no listado, pertenencia desactivada no listada, retirada con efecto inmediato y usuario desactivado → `403`.
- El alta no recibe ni devuelve datos de otros Servicios.

### D7. Rutas sin tenant y ADR 0002

El [ADR 0002](../../../docs/adr/0002-autorizacion-bd-servicio-en-ruta.md) enumera como rutas sin tenant `GET /api/v1/me`, «el alta de Servicios», `/internal/*` y las públicas.

- Decisión del humano: se sigue la estructura del ADR 0002. El listado usa la misma colección `/api/v1/services` que el alta que el ADR ya nombra; no se añade ninguna ruta nueva fuera de esa colección, no se escribe un ADR nuevo y el 0002 no se edita.
- El listado no opera sobre datos de un Servicio: devuelve el catálogo (`id`, `name`, `created_at`) filtrado por el acceso del usuario, que es lo que el front necesita para elegir el `service_id` de la ruta.
- La spec `api-auth` (requisito «Servicio en la ruta»), `docs/architecture.md` §4 y `docs/contracts/README.md` nombran la colección `/api/v1/services` (alta y listado).

### D8. Contrato, ejemplos y orden de trabajo

- `docs` define primero el contrato en `docs/contracts/README.md` y los ejemplos, marcado como *Pendiente (#45)* hasta que el back lo implemente:
  - `examples/service-response.json`: respuesta `201` del alta.
  - `examples/service-list-response.json`: respuesta `200` del listado.
  - `examples/validation-problem.json`: cuerpo `422`.
- El back implementa y sus tests de router comparan con esos ejemplos.
- **`openapi.yaml`**, igual que en `back-auth-users` (D9 y tareas 6.5 y 8.1):
  - Cada tarea del back que cambia el OpenAPI generado (4.3 y 4.4) regenera `docs/contracts/openapi.yaml` en el árbol de trabajo con `uv run python -m turnix_back.openapi_export`, para que el test de contrato y `--check` queden en verde al cerrar la tarea. Es la única escritura del agente del back fuera de `back/`, y no la commitea.
  - El fichero regenerado lo commitea el grupo `docs` (tarea 5.1).
  - El hook `pre-commit` compara con el árbol de trabajo, así que el commit del back pasa con el fichero regenerado sin commitear todavía.
  - La tarea 2.1 no cambia el OpenAPI generado: `ProblemDetails` no se toca y ningún endpoint real declara todavía el `422`.
- `docs` quita los *Pendiente* y actualiza versión y arquitectura.
- `front` regenera `src/api/schema.gen.ts` (`pnpm generate:api`); si no, `pnpm lint` falla.

### D9. Dependencias nuevas

Ninguna.

## Risks / Trade-offs

- [El `422` en `problem+json` cambia el formato de error de todo el API] → Hoy ningún endpoint del contrato `0.2.0` declara ni puede devolver un `422` (`GET` sin parámetros), y el front no trata ningún `422`. El cambio no rompe a nadie.
- [Un JSON mal formado recibe `422` sin autenticar] → Aceptado por el humano y recogido en la spec `api-service`. La respuesta no depende de ningún dato del back.
- [Mensajes genéricos («El valor no es válido.») para errores de Pydantic no previstos] → Suficiente para este cambio; cada endpoint nuevo que necesite un mensaje concreto usa una regla de `core/normalization.py` o amplía la tabla de D5.
- [No hay forma de crear pertenencias desde el API] → El listado de usuarios que no son superadministradores solo se puede probar con datos creados en tests. Es el alcance pedido; el alta de administradores y trabajadores llega en otra issue.
- [Nombres repetidos confunden en la página de selección] → Decisión del humano. El listado devuelve `created_at` e `id` para distinguirlos.
- [Un reintento o un doble clic del alta crea un Servicio duplicado que ningún endpoint puede retirar] → Consecuencia de permitir duplicados sin poder desactivar ni borrar. Mitigación: el front de #44 deshabilita el botón durante el envío. Hasta que exista la issue de desactivación, un duplicado solo se retira poniendo `is_active = false` directamente en la BD, con aprobación del humano.
- [Un Servicio desactivado no aparece ni al superadministrador] → Ningún endpoint desactiva Servicios todavía. La issue que añada esa gestión decidirá cómo verlos (p. ej. un filtro).
- [El orden con tildes depende de la colación de la BD, que ni `arch/` ni `docker-compose.yml` fijan] → Hoy las dos usan el valor por defecto `en_US.UTF-8`. El test de integración con `Área Ficticia` falla si deja de cumplirse (D4).
- [El ADR 0002 no nombra el listado] → Decisión del humano (D7): no hay ADR nuevo. Lo normativo para el listado es la spec `api-auth`.
- [Deltas de `api-contract` sobre un cambio sin archivar] → El requisito «Contrato OpenAPI versionado» de la spec principal sigue en `0.1.0` porque `back-auth-users` (`0.2.0`) está pendiente de archivar. El delta de este cambio contiene el requisito completo (`0.3.0`, incluido `/api/v1/me`), así que hay que archivar `back-auth-users` **antes** que este cambio.

## Migration Plan

1. Merge en `develop` y despliegue del back por el flujo habitual.
2. El humano actualiza la imagen del job `turnix-<entorno>-back-admin` y aplica la migración (`--args="alembic,upgrade,head"`), como indica `docs/guides/deploy-dev.md`.
3. Hasta que se aplique la migración, `GET`/`POST /api/v1/services` fallan con `500`; el resto del API no se ve afectado. Conviene aplicar la migración justo después de desplegar.
4. Vuelta atrás: desplegar la revisión anterior del back, **sin** `alembic downgrade`. La migración solo añade tablas, que la versión anterior ignora. Borrar las tablas (`downgrade -1`) elimina todos los Servicios y pertenencias: solo con aprobación explícita del humano.
