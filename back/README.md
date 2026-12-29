# turnix-back

API REST de Turnix (FastAPI) que se despliega en Cloud Run. Las reglas de trabajo en esta carpeta están en [`AGENTS.md`](AGENTS.md) y la arquitectura en [`docs/architecture.md`](../docs/architecture.md).

Endpoints actuales (contrato en [`docs/contracts/openapi.yaml`](../docs/contracts/openapi.yaml)):

| Método y ruta | `operationId` | Respuesta `200` |
|---|---|---|
| `GET /health` | `getHealth` | `{"status":"ok"}` (sonda de vida, fuera de `/api/v1`) |
| `GET /api/v1/ping` | `getPing` | `{"message":"pong","version":"<APP_VERSION o versión del paquete>"}` |

## Requisitos

- Python **3.12** (fijado en `.python-version`; `uv` lo usa o lo descarga).
- [**uv**](https://docs.astral.sh/uv/) (gestor de dependencias; `pyproject.toml` + `uv.lock`).
- **Docker** (para construir y probar la misma imagen que se publica en Cloud Run).

```bash
cd back
uv sync          # crea .venv con las dependencias (incluidas las de desarrollo)
```

## Ejecución en local

### 1. En proceso (desarrollo, recarga automática)

```bash
cd back
uv run fastapi dev src/turnix_back/main.py     # http://localhost:8000
curl -s localhost:8000/health
curl -s localhost:8000/api/v1/ping
```

Documentación interactiva en `http://localhost:8000/docs`. El front (`pnpm dev` en `front/`, puerto 5173) apunta por defecto a `http://localhost:8000`, y CORS ya permite `http://localhost:5173` y `http://localhost:4173`.

### 2. En contenedor (la misma imagen que Cloud Run)

```bash
cd back
docker build --build-arg APP_VERSION=local-test -t turnix-back .
docker run --rm -p 8000:8080 turnix-back       # el contenedor escucha en 8080 (PORT)
curl -s localhost:8000/api/v1/ping             # {"message":"pong","version":"local-test"}
```

La imagen se ejecuta con un usuario sin privilegios (UID 10001). La publicación en Cloud Run de `dev` se hace con `arch/scripts/deploy-back.sh` (ver [`docs/guides/deploy-dev.md`](../docs/guides/deploy-dev.md)).

## Variables de entorno

Toda la configuración llega por variables de entorno (`src/turnix_back/config.py`):

| Variable | Uso | Valor por defecto |
|---|---|---|
| `APP_VERSION` | Versión desplegada que devuelve `/api/v1/ping`. En la imagen se fija con `--build-arg APP_VERSION=...`. | Versión del paquete (`0.1.0`); en la imagen, `dev` si no se pasa el argumento |
| `CORS_ALLOWED_ORIGINS` | Orígenes permitidos para CORS, separados por comas. Nunca `*`. | `http://localhost:5173,http://localhost:4173` |
| `PORT` | Puerto en el que escucha el contenedor (lo fija Cloud Run). | `8080` |

## Contrato OpenAPI

`docs/contracts/openapi.yaml` se **genera** desde la app y no se edita a mano (ver [`docs/contracts/README.md`](../docs/contracts/README.md)):

```bash
cd back
uv run python -m turnix_back.openapi_export            # regenera ../docs/contracts/openapi.yaml
uv run python -m turnix_back.openapi_export --check    # 0 si está al día; 1 y mensaje si no
```

`--output PATH` permite escribir (o comprobar) otra ruta. `info.version` es la versión del contrato (`API_CONTRACT_VERSION`), no `APP_VERSION`, así que la salida no depende del entorno.

## Calidad

```bash
cd back
uv run ruff check . && uv run ruff format --check .
uv run mypy src                         # mypy --strict
uv run pytest                           # unitarios + integración HTTP (+ contrato)
uv run pytest -m "not integration"      # solo los rápidos durante el desarrollo
```

Estructura de tests: `tests/unit/` (replica `src/turnix_back/`), `tests/integration/` (HTTP contra la app real con `httpx.AsyncClient`, marcados `@pytest.mark.integration`) y `tests/contract/` (conformidad con `docs/contracts/`). En este cambio no hay base de datos, así que todavía no hay `docker-compose.yml` ni `db-test`.
