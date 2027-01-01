# Contratos entre componentes

`docs/contracts/` guarda los contratos técnicos entre los componentes de Turnix. Son la fuente de verdad técnica: ningún componente depende de detalles internos de otro, solo de lo que está aquí (ver [arquitectura §6](../architecture.md#6-contratos) y las reglas de [`docs/AGENTS.md`](../AGENTS.md)).

Los contratos se crean o modifican **siempre** a través de un cambio de OpenSpec, como primera tarea del cambio y antes de que `back`, `solver` o `front` los implementen.

## Contratos

| Fichero | Contrato | Formato | Estado |
|---|---|---|---|
| [`openapi.yaml`](openapi.yaml) | API REST del back consumida por el front (front ↔ back) | OpenAPI 3.1, `info.version` `0.2.0` | Generado desde el back (cambio `back-skeleton`, issue #6; `GET /api/v1/me` y `bearerAuth` en el cambio `back-auth-users`, issue #27) |
| `solver-input.schema.json` | Entrada autocontenida del solver (back → solver) | JSON Schema 2020-12 con `schema_version` | *Pendiente* ([arquitectura §6](../architecture.md#6-contratos)) |
| `solver-output.schema.json` | Resultado del solver (solver → back) | JSON Schema 2020-12 con `schema_version` | *Pendiente* ([arquitectura §6](../architecture.md#6-contratos)) |
| `solver-callbacks.md` | Endpoints internos de progreso y resultado (solver → back) | Markdown | *Pendiente* ([arquitectura §6](../architecture.md#6-contratos)) |

## `openapi.yaml`: se genera, no se edita a mano

`openapi.yaml` lo **genera el back** a partir de la propia aplicación FastAPI (`create_app().openapi()`). **No se edita a mano**: cualquier cambio del contrato se hace cambiando el back y regenerando el fichero. La salida es determinista y `info.version` es la versión del contrato (`0.2.0`), no la versión desplegada (`APP_VERSION`), así que el resultado no depende del entorno.

### Regenerar el contrato

```bash
cd back && uv run python -m turnix_back.openapi_export
```

Escribe `docs/contracts/openapi.yaml` (ruta por defecto, relativa a `back/`; se puede cambiar con `--output PATH`). Una segunda ejecución no produce cambios.

### Comprobar que está al día (`--check`)

```bash
cd back && uv run python -m turnix_back.openapi_export --check
```

No escribe nada. Termina con `0` si el fichero versionado coincide con el generado. Si difiere o no existe, termina con `1` e imprime en stderr:

```text
docs/contracts/openapi.yaml está desactualizado. Regenéralo con: cd back && uv run python -m turnix_back.openapi_export
```

### Quién lo comprueba

1. **Hook `pre-commit`** ([`.githooks/pre-commit`](../../.githooks/pre-commit)): si el commit incluye cambios bajo `back/` o en `docs/contracts/openapi.yaml`, ejecuta la comprobación `--check` y **rechaza el commit** si el contrato está desactualizado, indicando cómo regenerarlo. Requiere `uv` en el `PATH`; si no está, el commit se rechaza con un mensaje que lo explica. Los commits que no tocan `back/` ni el contrato no ejecutan la comprobación. El hook se activa una vez por clon con `git config core.hooksPath .githooks` (ver [`AGENTS.md`](../../AGENTS.md) raíz).
   - *Limitación conocida:* la comprobación usa el árbol de trabajo, no solo el índice; con cambios preparados parcialmente puede dar un falso verde o rojo.
2. **Test de contrato del back** (`back/tests/contract/test_openapi_in_sync.py`): falla si el OpenAPI generado por la app difiere de `docs/contracts/openapi.yaml`.
3. **CI de PRs**: el job `back` de [`ci.yml`](../../.github/workflows/ci.yml) (workflow reutilizable `back-checks.yml`) ejecuta también `openapi_export --check`.

## Endpoints actuales

| Método y ruta | `operationId` | Seguridad | Respuesta `200` | Estado |
|---|---|---|---|---|
| `GET /health` | `getHealth` | Pública | `{"status":"ok"}` | En `openapi.yaml` |
| `GET /api/v1/ping` | `getPing` | Pública | `{"message":"pong","version":"<string>"}` | En `openapi.yaml` |
| `GET /api/v1/me` | `getMe` | `bearerAuth` | `{"name":"<string>","email":"<string>","is_super_admin":<boolean>}` ([ejemplo](examples/me-response.json)) | En `openapi.yaml` |

- `GET /health` es la sonda de vida (liveness) y está fuera del prefijo versionado `/api/v1`.
- El documento declara `servers: [{url: "/"}]` y `security: []` en `GET /health` y `GET /api/v1/ping`, que son y seguirán siendo públicas (sin autenticación). El resto de operaciones de `/api/v1` exigen `bearerAuth` ([sección siguiente](#autenticación-bearerauth)), declarado en `components.securitySchemes` y en la `security` de cada operación (hoy, `GET /api/v1/me`).
- En `GET /api/v1/ping`, `version` es la versión desplegada del back (`APP_VERSION`; por defecto, la versión del paquete `turnix-back`).

### `GET /api/v1/me`

Devuelve los datos del usuario autenticado, tal como están guardados en la base de datos del back:

| Campo | Tipo | Descripción |
|---|---|---|
| `name` | `string` | Nombre del usuario. |
| `email` | `string` | Email del usuario. |
| `is_super_admin` | `boolean` | `true` si el usuario es superadministrador (`SuperAdmin`). |

| Código | Cuándo |
|---|---|
| `200` | Usuario autenticado y activo en la BD. Cuerpo como [`examples/me-response.json`](examples/me-response.json). |
| `401` | Sin cabecera `Authorization`, o con un token inválido, caducado o mal formado. |
| `403` | Token válido, pero el uid no existe en la BD o el usuario está desactivado. |

Las respuestas `401` y `403` tienen cuerpo `application/problem+json` ([formato de error](#formato-de-error-applicationproblemjson)).

El ejemplo [`examples/me-response.json`](examples/me-response.json) (datos ficticios) lo usan el back en el test del endpoint y el front en sus mocks.

## Autenticación (`bearerAuth`)

Contrato fijado por el cambio de OpenSpec `auth-authorization-docs` (issue #25; spec `api-auth`) y decisión en el [ADR 0002](../adr/0002-autorizacion-bd-servicio-en-ruta.md). Reflejado en `openapi.yaml` desde la versión `0.2.0` (cambio `back-auth-users`, issue #27).

- **Esquema de seguridad `bearerAuth`**: HTTP bearer (`type: http`, `scheme: bearer`, `bearerFormat: JWT`), lo que genera FastAPI con `HTTPBearer`. El nombre `bearerAuth` y el `operationId` `getMe` son normativos: el `openapi.yaml` regenerado debe usarlos tal cual.
- **Token**: el front envía el ID token de Firebase del usuario en la cabecera `Authorization: Bearer <ID token>`. El back lo verifica y resuelve el usuario y sus permisos en su propia base de datos a partir del uid; no lee roles ni servicios de claims del token.
- **Operaciones afectadas**: todas las de `/api/v1` salvo las declaradas públicas (`GET /api/v1/ping`). `GET /health` queda fuera de `/api/v1` y es pública.
- **Códigos de error**:

  | Código | Cuándo |
  |---|---|
  | `401` | Sin token, o con un token inválido, caducado o mal formado. |
  | `403` | Token válido, pero el uid no existe en la BD o el usuario está desactivado. |
  | `404` | En `/api/v1/services/{service_id}/...`, el usuario no pertenece a ese Servicio ni es `SuperAdmin` (mismo código que para un `service_id` inexistente: no se revela si existe). |
  | `403` | En `/api/v1/services/{service_id}/...`, el usuario tiene acceso al Servicio pero no el rol que exige la operación. |

- **Rutas**: los endpoints que operan sobre datos de un Servicio siguen el patrón `/api/v1/services/{service_id}/...`. Fuera de ese prefijo solo hay rutas sin tenant: `GET /api/v1/me`, el alta de servicios y `/internal/*` (estas últimas autenticadas con OIDC de la service account del solver, no con `bearerAuth`).

### Formato de error (`application/problem+json`)

Las respuestas `401` y `403` de las operaciones con `bearerAuth` tienen cuerpo `application/problem+json` ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)), con el esquema `ProblemDetails` declarado en `openapi.yaml`:

| Campo | Tipo | Descripción |
|---|---|---|
| `type` | `string` | Siempre `about:blank`. |
| `title` | `string` | Título del error en español: `No autenticado` (`401`) o `Acceso denegado` (`403`). |
| `status` | `integer` | El código HTTP. |
| `detail` | `string` (opcional) | Explicación en español para la persona usuaria. |

Ejemplo de `401` (las respuestas `401` incluyen además la cabecera `WWW-Authenticate: Bearer`):

```json
{
  "type": "about:blank",
  "title": "No autenticado",
  "status": 401,
  "detail": "Falta la cabecera Authorization: Bearer <ID token>."
}
```
