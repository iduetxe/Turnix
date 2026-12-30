# Design

## Context

- `docs/contracts/openapi.yaml` **lo genera el back** (`turnix_back.openapi_export`), y tres controles impiden editarlo a mano:
  - el hook `pre-commit` (`--check` cuando el commit toca `back/` o el contrato);
  - el test `back/tests/contract/test_openapi_in_sync.py`;
  - el job `back` de CI.
- Este cambio solo toca `docs/` (ver proposal.md, Impact). Los agentes de carpeta no pueden modificar otras carpetas.
- `docs/AGENTS.md`: un ADR aceptado no se edita, solo se sustituye. Cada cambio de contrato incluye un ejemplo en `contracts/examples/`. No se documenta comportamiento no aprobado sin marcarlo *Pendiente*.

## Goals / Non-Goals

**Goals:**
- Que #26, #27 y #28 puedan implementar en paralelo contra un contrato y una decisión cerrados.

**Non-Goals:**
- Generar o validar `openapi.yaml` con `/me`; eso lo hace #27.
- Definir tablas, migraciones o el formato de error del back más allá del código HTTP.

## Decisions

- **D1 — El contrato se fija como spec + README + ejemplo, no en `openapi.yaml`.** La spec `api-auth` es la referencia normativa. `docs/contracts/README.md` añade una sección «Autenticación (`bearerAuth`)» y la fila `GET /api/v1/me` (`getMe`) marcada *Pendiente (#27)*, con las respuestas 200/401/403. `examples/me-response.json` sirve a #27 (test del endpoint) y a #28 (mocks).
  - *Alternativa descartada*: editar `openapi.yaml` a mano, porque rompe el principio «se genera, no se edita» y los tres controles lo rechazarían.
  - *Alternativa descartada*: un único cambio docs+back, porque el humano prefirió mantener las subtareas separadas.
- **D2 — `bearerAuth` como esquema HTTP bearer (`type: http`, `scheme: bearer`, `bearerFormat: JWT`).** Es lo que FastAPI genera con `HTTPBearer`, así #27 puede producirlo tal cual. En el README se documentan el nombre `bearerAuth` y el `operationId` `getMe` para que el YAML generado coincida.
- **D3 — ADR 0002 con Estado «Aceptado».** La decisión ya está tomada en #24. Sigue el formato de ADR 0001 (Estado, Contexto, Decisión, Alternativas consideradas, Consecuencias).
- **D4 — La guía usa el comando previsto** (`uv run python -m turnix_back.cli create-superadmin --email … --name …`) con un aviso *Pendiente* hasta que #27 se mergee. #27 la ajusta si el comando cambia. La guía se enlaza desde `docs/guides/deploy-dev.md`.
- **Aislamiento multi-tenant**: el ADR documenta que el `service_id` va en la ruta, que el back comprueba pertenencia o rol `SuperAdmin` antes de cualquier acceso y que los repositorios filtran por él. Para un servicio ajeno se responde 404, de modo que no se revela su existencia. No hay cambios de datos en este cambio.
- **Dependencias nuevas**: ninguna.

## Risks / Trade-offs

- [El contrato documentado diverge del YAML que genere #27] → La spec y el README fijan los nombres exactos (`bearerAuth`, `getMe` y los campos). #27 comprueba con el ejemplo y actualiza el README quitando *Pendiente*.
- [La guía describe un comando que aún no existe] → Aviso *Pendiente* visible; #27 la revisa como parte de su definición de terminado.
