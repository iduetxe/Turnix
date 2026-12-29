# Contratos entre componentes

`docs/contracts/` guarda los contratos técnicos entre los componentes de Turnix. Son la fuente de verdad técnica: ningún componente depende de detalles internos de otro, solo de lo que está aquí (ver [arquitectura §6](../architecture.md#6-contratos) y las reglas de [`docs/AGENTS.md`](../AGENTS.md)).

Los contratos se crean o modifican **siempre** a través de un cambio de OpenSpec, como primera tarea del cambio y antes de que `back`, `solver` o `front` los implementen.

## Contratos

| Fichero | Contrato | Formato | Estado |
|---|---|---|---|
| [`openapi.yaml`](openapi.yaml) | API REST del back consumida por el front (front ↔ back) | OpenAPI 3.1, `info.version` `0.1.0` | Generado desde el back (cambio `back-skeleton`, issue #6) |
| `solver-input.schema.json` | Entrada autocontenida del solver (back → solver) | JSON Schema 2020-12 con `schema_version` | *Pendiente* ([arquitectura §6](../architecture.md#6-contratos)) |
| `solver-output.schema.json` | Resultado del solver (solver → back) | JSON Schema 2020-12 con `schema_version` | *Pendiente* ([arquitectura §6](../architecture.md#6-contratos)) |
| `solver-callbacks.md` | Endpoints internos de progreso y resultado (solver → back) | Markdown | *Pendiente* ([arquitectura §6](../architecture.md#6-contratos)) |

## `openapi.yaml`: se genera, no se edita a mano

`openapi.yaml` lo **genera el back** a partir de la propia aplicación FastAPI (`create_app().openapi()`). **No se edita a mano**: cualquier cambio del contrato se hace cambiando el back y regenerando el fichero. La salida es determinista y `info.version` es la versión del contrato (`0.1.0`), no la versión desplegada (`APP_VERSION`), así que el resultado no depende del entorno.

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

| Método y ruta | `operationId` | Respuesta `200` |
|---|---|---|
| `GET /health` | `getHealth` | `{"status":"ok"}` |
| `GET /api/v1/ping` | `getPing` | `{"message":"pong","version":"<string>"}` |

- `GET /health` es la sonda de vida (liveness) y está fuera del prefijo versionado `/api/v1`.
- El documento declara `servers: [{url: "/"}]` y `security: []` en cada operación: hoy ambas son públicas (sin autenticación). Cuando llegue Firebase Auth se añadirá su `securityScheme` y cambiará `security` en las operaciones de `/api/v1`.
- En `GET /api/v1/ping`, `version` es la versión desplegada del back (`APP_VERSION`; por defecto, la versión del paquete `turnix-back`).
