# Proposal

Issue: [#33 — Definir en el HARNES arquitectura de Front](https://github.com/iduetxe/Turnix/issues/33)

## Why

`front/AGENTS.md` describe cómo debe programarse el front (capas, `features/*` que no se importan entre sí, textos solo en i18n, nada de `localStorage`, cliente de API generado…), pero casi nada de eso se comprueba de forma automática: la única regla que hace fallar `pnpm lint` es `no-explicit-any`. Además, el harness promete piezas que no existen (`pnpm generate:api`, cliente generado, React Router, TanStack Query, MSW, `renderWithProviders`), y el ping sigue usando tipos escritos a mano. Un agente puede saltarse cualquier regla sin que ninguna comprobación lo detecte.

La issue #33 pide que la IA tenga definido en el harness **cómo se programa en el front, la estructura de ficheros, las reglas que no se pueden saltar y cómo se validan**. Hay que hacerlo ahora, antes de que lleguen las primeras funcionalidades reales (#28 autenticación del front y las pantallas del MVP), para que todas nazcan sobre la misma base y las mismas validaciones.

Cubre la base técnica de PRD §6 (aplicación web responsive, accesible y en español) y la capa *Frontend web* de `docs/architecture.md`.

## What Changes

- **Arquitectura del front documentada (`docs/`)**: ADR 0004 con las capas de `front/src/`, la matriz de dependencias permitidas, las reglas no negociables y cómo se valida cada una. Además, una sección «Arquitectura del front» en `docs/architecture.md` que enlaza al ADR.
- **Base técnica del front (`front/`)**: estructura de carpetas por capas (`app/`, `api/`, `features/`, `components/`, `i18n/`, `lib/`, `test/`; `auth/` queda reservada para #28), React Router con una página «no encontrada», TanStack Query, el cliente de API **generado** desde `docs/contracts/openapi.yaml` (`pnpm generate:api`) y los helpers de test (`renderWithProviders` y MSW). El ping de la página inicial pasa a usar el cliente generado sin cambiar su comportamiento visible, y se elimina `src/lib/api.ts`, que tenía los tipos escritos a mano.
- **Reglas validadas automáticamente (`front/`)**: `pnpm lint` pasa a fallar cuando se incumple cualquiera de estas reglas:
  - fronteras entre capas: una `feature` no importa de otra, `components/` no importa de `api/`, nada de producción importa de `test/`, etc.;
  - un fichero en `src/` fuera de las capas definidas;
  - un texto visible literal en un componente;
  - `localStorage`/`sessionStorage`, `console`, `dangerouslySetInnerHTML` o `export default`;
  - `fetch` fuera de `api/`, Firebase fuera de `auth/` o `new Date` fuera de `lib/`;
  - `@ts-ignore`;
  - desactivar una regla sin justificarla, o desactivar una regla de arquitectura;
  - el cliente generado desactualizado respecto al contrato;
  - el formato Prettier.

  `pnpm typecheck` falla con claves de i18n inexistentes. `pnpm test` falla si un test unitario hace una petición de red no simulada o si la cobertura baja del **80 %**. `pnpm build` falla si el JavaScript inicial supera **250 kB gzip**. Todo queda dentro de los comandos que ya ejecuta `front-checks.yml`, así que la CI no cambia.
- **Validación local (repo)**: `.githooks/pre-commit` ejecuta `pnpm lint` y `pnpm typecheck` de `front/` cuando el commit toca `front/`. Un hook `PostToolUse` de Claude Code (`.claude/settings.json`) pasa ESLint sobre cada fichero `.ts`/`.tsx` de `front/` que edita un agente y le devuelve los errores al momento.
- **Harness reescrito**: `front/AGENTS.md` lleva la estructura real, la tabla «regla → cómo se valida», el estado de cada pieza del stack y el ciclo TDD. El `AGENTS.md` raíz documenta los nuevos hooks.

Decisiones tomadas con el humano: alcance «harness + base técnica» (el harness no promete nada que no exista); validación en CI, en `pre-commit` y con un hook de Claude; umbrales de cobertura y de presupuesto de bundle.

Supuestos menores (anotados en `design.md`):
- una ruta desconocida muestra una página «Página no encontrada» con enlace al inicio;
- el ping no reintenta, para que el error siga apareciendo enseguida;
- el cliente generado se versiona en el repositorio.

Fuera de alcance:
- Firebase Auth, el login y las guardas de ruta (issue #28; aquí solo se reserva `auth/` y la regla de que Firebase solo se importa allí);
- instalar Radix UI, react-hook-form, zod y date-fns (se instalan con la primera funcionalidad que los use, y `front/AGENTS.md` lo indica);
- cambios en los workflows de `.github/`;
- `back/`, `solver/` y `arch/`.

No modifica ningún contrato de `docs/contracts/`: el front solo lo **consume** para generar su cliente.

## Capabilities

### New Capabilities
- `web-architecture`: estructura por capas del front, fronteras entre capas, reglas de código no negociables y su validación automática (lint, tipos, tests, cobertura, presupuesto de bundle, cliente generado al día y validación local antes del commit y en cada edición de un agente).

### Modified Capabilities
<!-- Ninguna. `web-api-status` mantiene su comportamiento visible (mismos textos y estados), solo cambia la implementación al cliente generado. `web-app-shell` no cambia sus requisitos: la regla de textos desde i18n pasa a validarse en `web-architecture`. -->

## Impact

- **Carpetas**:
  - `docs/`: ADR 0004 y `architecture.md`;
  - `front/`: código, configuración, dependencias, tests, `AGENTS.md` y `README.md`;
  - repo: `.githooks/pre-commit` y su test, `.claude/settings.json`, `.claude/hooks/` y su test, y el `AGENTS.md` raíz.
  - No afecta a `back/`, `solver/`, `arch/` ni `.github/`.
- **Dependencias nuevas del front** (justificadas en `design.md`):
  - de producción: `react-router`, `@tanstack/react-query` y `openapi-fetch`;
  - de desarrollo: `openapi-typescript`, `msw`, `@vitest/coverage-v8`, `eslint-plugin-boundaries`, `eslint-plugin-i18next` y `@eslint-community/eslint-plugin-eslint-comments`.
- **Efecto en otros cambios**: cualquier cambio futuro que modifique `docs/contracts/openapi.yaml` necesitará una tarea de `front` para ejecutar `pnpm generate:api`; si no, la CI del front falla. Se documenta en el ADR y en `front/AGENTS.md`.
- Los commits que tocan `front/` necesitan `pnpm` y las dependencias del front instaladas.
- Sin impacto en el aislamiento multi-tenant: no se tocan datos de ningún Servicio.
