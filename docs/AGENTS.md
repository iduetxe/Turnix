# AGENTS.md — docs/

Lee primero el [`AGENTS.md` de la raíz](../AGENTS.md). Este fichero añade las reglas propias de la documentación.

## Propósito

`docs/` es la memoria del proyecto: qué se construye (PRD), cómo está diseñado (arquitectura, ADRs) y cómo se comunican los componentes (contratos). Las especificaciones funcionales detalladas viven en `openspec/specs/`; `docs/` no las duplica, las enlaza.

## Estructura

```
docs/
├── PRD.md                  ← requisitos de producto (fuente de verdad)
├── architecture.md         ← arquitectura de despliegue y flujos
├── glossary.md             ← glosario de dominio ES ↔ EN con descripción (refleja la tabla del AGENTS.md raíz)
├── adr/                    ← Architecture Decision Records
│   └── NNNN-titulo-corto.md
├── contracts/              ← contratos entre componentes (fuente de verdad técnica)
│   ├── openapi.yaml
│   ├── solver-input.schema.json
│   ├── solver-output.schema.json
│   └── solver-callbacks.md
└── guides/                 ← guías de usuario, desarrollo local y operación
```

## Convenciones

- Markdown, en **español**. Identificadores técnicos (endpoints, campos, clases) en inglés y en `código`.
- Diagramas en **Mermaid** dentro del propio Markdown; nada de imágenes binarias de diagramas que no se puedan editar.
- Un ADR por decisión, numeración correlativa, con las secciones: *Contexto*, *Decisión*, *Alternativas consideradas*, *Consecuencias*, *Estado* (propuesto / aceptado / sustituido por NNNN). Un ADR aceptado no se edita: se sustituye por otro.
- Enlaces relativos entre documentos.

## Contratos (`contracts/`)

- `openapi.yaml`: OpenAPI 3.1. Es la referencia para `back` (que lo implementa) y `front` (que genera su cliente a partir de él).
- Esquemas del solver: JSON Schema 2020-12, con un campo `schema_version` (semver). Un cambio incompatible sube la versión mayor.
- Cada cambio de contrato incluye un ejemplo válido (`examples/`) que back y solver usan en sus tests.
- Los contratos se modifican **solo** como primera tarea de un cambio de OpenSpec, antes de que back, solver o front los implementen.

## Guardrails

- `PRD.md` solo se modifica por petición explícita del humano.
- No documentar comportamiento que no exista o no esté aprobado en OpenSpec; si hay algo pendiente, se marca como *Pendiente*.
- Sin datos reales de personas, servicios ni hospitales en ejemplos: siempre ficticios.
- Sin secretos, URLs internas con tokens ni identificadores de proyectos reales de GCP.

## Verificación

- Los ficheros YAML/JSON de `contracts/` deben ser válidos: OpenAPI validado (p. ej. `npx @redocly/cli lint docs/contracts/openapi.yaml`) y ejemplos validados contra su JSON Schema.
- Los enlaces relativos deben resolver.
