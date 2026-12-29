# AGENTS.md — solver/

Lee primero el [`AGENTS.md` de la raíz](../AGENTS.md). Este fichero define cómo se programa el motor de optimización y sus guardrails propios. Solo modificas ficheros dentro de `solver/`.

## Propósito

Microservicio **sin estado** que recibe una entrada autocontenida (conforme a `docs/contracts/solver-input.schema.json`), construye un modelo **OR-Tools CP-SAT**, lo resuelve y devuelve al back la asignación, las métricas de equidad y, si no hay solución, un diagnóstico legible. Se despliega como **Cloud Run service privado**, invocado por **Cloud Tasks**.

## Stack

- Python **3.12**, gestor de dependencias **uv**.
- **ortools** (CP-SAT).
- **Pydantic v2** para la entrada/salida (generada o alineada con los JSON Schema del contrato).
- **FastAPI** solo como capa HTTP fina (`POST /solve`, `GET /healthz`).
- **httpx** para los callbacks al back, con token OIDC de la service account.
- Calidad: **ruff**, **mypy --strict**, **pytest**, **hypothesis** para tests basados en propiedades.

## Estructura

```
solver/
├── pyproject.toml
├── Dockerfile
├── src/turnix_solver/
│   ├── api.py                ← HTTP: recibe la tarea, lanza la resolución, envía callbacks
│   ├── contract/             ← modelos Pydantic de entrada/salida + validación de schema_version
│   ├── model/                ← construcción del modelo CP-SAT
│   │   ├── variables.py
│   │   ├── hard/             ← un módulo por restricción dura (PRD §4.1)
│   │   └── soft/             ← un módulo por objetivo blando (PRD §4.2) con su peso
│   ├── solve.py              ← parámetros del solver, límites de tiempo, callback de progreso
│   ├── diagnosis.py          ← explicación de infactibilidad
│   ├── checker.py            ← verificador independiente de reglas duras sobre una solución
│   └── metrics.py            ← matriz de equidad anual por día (L–D + Festivos)
└── tests/
    ├── unit/                 ← cada restricción en instancias mínimas
    ├── scenarios/            ← casos de negocio completos (caso de cliente del PRD §2.2)
    ├── property/             ← hypothesis: toda solución devuelta pasa el checker
    └── benchmarks/           ← instancias de tamaño SLA
```

El núcleo (`contract`, `model`, `solve`, `diagnosis`, `checker`, `metrics`) **no** importa nada de HTTP ni de GCP: debe poder ejecutarse desde un test o un script con un JSON de entrada.

## Modelado

- **Restricciones duras** (PRD §4.1) como restricciones del modelo, nunca como penalizaciones. Cada una en su módulo, con nombre y documentación que cite la regla del PRD.
- **Restricciones blandas** (PRD §4.2) como términos del objetivo con pesos configurables y explícitos en un único sitio.
- **Equidad:** contadores independientes por cada día (Lunes…Domingo) más Festivos, sumando histórico anual + periodo actual, comparando solo entre trabajadores con contratos equivalentes.
- Los turnos de apoyo de mañana no generan saliente ni computan en equidad.
- Los salientes heredados del último día del periodo anterior y los bloques de festivos llegan en la entrada; el solver no los infiere.
- Toda cuota es un **mínimo obligatorio**.
- Para el diagnóstico de infactibilidad, cada familia de restricciones duras se activa mediante literales de suposición (*assumptions*) con identificadores trazables (día, sección/guardia, trabajador, regla), de modo que `sufficient_assumptions_for_infeasibility` se traduzca a un mensaje en español comprensible para un administrador no técnico.

## Rendimiento (SLA del PRD)

- 1 mes, 15–50 trabajadores: **< 30 s**. Bloque de 3–4 meses: **< 2 min**.
- Siempre con `max_time_in_seconds` explícito y `num_workers` ajustado a las vCPU de Cloud Run.
- Resultados reproducibles: semilla fija (`random_seed`) por ejecución, incluida en la salida.
- Si se alcanza el límite con una solución factible no óptima, se devuelve con estado `feasible` y el gap; nunca se devuelve una solución no factible.
- Los benchmarks registran tiempo y valor del objetivo; un cambio que empeore el tiempo por encima del SLA no se da por terminado.

## Integración

- `POST /solve` es idempotente por `run_id`.
- Progreso: callback periódico al back (no más de uno cada pocos segundos) con estado, mejor objetivo y tiempo transcurrido.
- Resultado: un único callback final con `status` ∈ {`optimal`, `feasible`, `infeasible`, `failed`} conforme a `solver-output.schema.json`.
- Antes de enviar cualquier solución se pasa por `checker.py`; si falla, se reporta como `failed` (bug interno), nunca como solución.

## Comandos

```bash
uv sync
uv run ruff check . && uv run ruff format --check .
uv run mypy src
uv run pytest                              # unit + scenarios + property
uv run pytest tests/benchmarks -m benchmark
uv run python -m turnix_solver.cli examples/input.json   # resolución local sin HTTP
```

## Definición de terminado

- Cada restricción nueva o modificada tiene: test unitario mínimo que demuestra que se cumple, test que demuestra que su violación hace el problema infactible (para las duras) y un mensaje de diagnóstico.
- `checker.py` cubre la regla, y su implementación es **independiente** del modelo (no reutiliza el código de construcción de restricciones).
- Escenario del caso de cliente del PRD §2.2 en verde.
- Benchmarks dentro del SLA.
- `ruff`, `mypy --strict` y `pytest` en verde.

## Guardrails

- Sin acceso a base de datos, Firebase ni APIs de terceros; la única llamada saliente es el callback al back.
- Sin estado entre ejecuciones (ni ficheros, ni cachés compartidas).
- No convertir una regla dura en blanda para "conseguir" una solución.
- No modificar `docs/contracts/`: si el contrato no encaja, para y repórtalo.
- No registrar en logs la entrada completa (contiene nombres de trabajadores); solo `run_id`, `service_id`, tamaños y tiempos.
