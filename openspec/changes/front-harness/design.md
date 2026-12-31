# Design

## Context

Estado actual de `front/` (ver proposal.md — Why):

- React 18 + TypeScript strict + Vite 8, Tailwind 4, i18next, Vitest 5 + Testing Library y Playwright + axe.
- Código: `src/app/{App,HomePage,ApiStatus}.tsx`, `src/lib/{api,config}.ts` (tipos del ping escritos a mano), `src/i18n/`, `src/test/setup.ts` y `scripts/deploy.sh` con su test.
- ESLint con `strictTypeChecked` y `react-hooks`; ninguna regla de arquitectura.
- `front-checks.yml` (CI de PRs y puerta del despliegue) ejecuta `pnpm lint`, `typecheck`, `test`, `build` y `test:e2e`. Este cambio no toca `.github/`, que es responsabilidad de `arch/`. Por eso toda validación nueva tiene que colgar de esos cinco comandos.
- `.githooks/pre-commit` ya bloquea commits en `main`/`develop` y comprueba el contrato OpenAPI cuando se toca `back/`. Tiene un test en `.githooks/tests/pre-commit_test.sh`, con herramientas falsas en el `PATH`.
- No existe `.claude/settings.json`.
- La autenticación del front es la issue #28. Aquí no se instala Firebase.

## Goals / Non-Goals

**Goals:**
- Que cada regla no negociable de `front/AGENTS.md` tenga una validación automática que falle, o que el harness la marque explícitamente como «revisión humana».
- Que el harness describa solo lo que existe.
- Que la validación llegue en tres momentos: al editar (hook de Claude), al hacer commit (`pre-commit`) y en la PR (CI, sin cambiar workflows).

**Non-Goals:**
- Diseño visual, sistema de componentes o Radix UI.
- Firebase Auth y las guardas de ruta (#28).
- Validar «un componente por fichero» o la nomenclatura del glosario: quedan como revisión humana.
- Medir accesibilidad en unitarios: sigue con axe en e2e.

## Decisions

### D1. Capas y matriz de dependencias

```
src/
├── main.tsx            ← arranque: monta <AppProviders><AppRouter/></AppProviders>
├── app/                ← router, providers, layout, páginas transversales (NotFoundPage)
├── api/                ← cliente generado (schema.gen.ts), client.ts y hooks de TanStack Query por operación
├── auth/               ← reservado para #28 (Firebase Auth, sesión, guardas)
├── features/<nombre>/  ← una carpeta por funcionalidad (home/ con HomePage y ApiStatus)
├── components/         ← UI reutilizable sin dominio ni datos
├── i18n/               ← es.json, init y tipos de recursos
├── lib/                ← utilidades puras (config, fechas, formato)
└── test/               ← renderWithProviders, servidor MSW y handlers
```

| Desde \ puede importar | app | api | auth | features (misma) | features (otra) | components | i18n | lib | test |
|---|---|---|---|---|---|---|---|---|---|
| app | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ |
| features/X | ✘ | ✔ | ✔ | ✔ | ✘ | ✔ | ✔ | ✔ | ✘ |
| auth | ✘ | ✔ | ✔ | — | ✘ | ✘ | ✔ | ✔ | ✘ |
| components | ✘ | ✘ | ✘ | — | ✘ | ✔ | ✔ | ✔ | ✘ |
| api | ✘ | ✔ | ✘ | — | ✘ | ✘ | ✘ | ✔ | ✘ |
| i18n / lib | ✘ | ✘ | ✘ | — | ✘ | ✘ | solo i18n / solo lib | | ✘ |
| `*.test.ts(x)` y test/ | igual que su capa + ✔ test |||||||||

Los paquetes externos (React, react-i18next…) no son capas. Su uso lo restringe D3.

`main.tsx` es el único fichero suelto de `src/` y puede importar de `app` e `i18n`. Las importaciones entre capas usan el alias `@/` (configurado en `tsconfig.app.json` y en Vite). Dentro de una misma capa se usan rutas relativas.

### D2. Fronteras con `eslint-plugin-boundaries`

Cada capa es un *element type* del plugin, con su patrón de ruta. `features` se captura por nombre (`features/*`), de modo que la regla distingue «misma» de «otra» funcionalidad. Se activan:
- `boundaries/dependencies` en `error`, con la matriz de D1;
- `boundaries/no-unknown-files` en `error`, para ficheros fuera de las capas;
- `boundaries/no-private` no se activa.

`test/` y los `*.test.ts(x)` son un *element type* propio que hereda los permisos de su capa y añade `test`.

Alternativas consideradas:
- `no-restricted-imports` de ESLint: no puede expresar «cualquier otra feature salvo la propia» sin una entrada por funcionalidad.
- `dependency-cruiser`: es otra herramienta, con su propio comando y su propia configuración, y no da avisos en el editor ni en el hook de Claude.

Dependencia de desarrollo nueva, sin efecto en el bundle.

### D3. Reglas de construcciones prohibidas con ESLint core

Todas usan reglas nativas de ESLint, con mensajes en español que explican la alternativa:
- `no-console`: `error`.
- `no-restricted-globals`: `localStorage`, `sessionStorage`; y `fetch` en todo `src/` salvo `api/` y `test/` (con un override por carpeta).
- `no-restricted-properties`: `window.localStorage` y `window.sessionStorage`.
- `no-restricted-syntax`: `JSXAttribute[name.name='dangerouslySetInnerHTML']`, `ExportDefaultDeclaration` y `NewExpression[callee.name='Date']`/`MemberExpression[object.name='Date'][property.name='now']` fuera de `lib/`.
- `no-restricted-imports`: `firebase` y `firebase/*` fuera de `auth/`; `openapi-fetch` fuera de `api/`.
- `@typescript-eslint/ban-ts-comment`: `ts-ignore` prohibido y `ts-expect-error` con descripción mínima.

Excepciones:
- Los ficheros de configuración de la raíz de `front/` (`vite.config.ts`, `eslint.config.ts`, `playwright.config.ts`) quedan fuera de la regla de `export default`, porque sus herramientas la exigen.
- `scripts/` y `tests/` quedan fuera de las reglas de capas. `scripts/` puede usar `console`, porque sus mensajes son su salida; `tests/` no.

### D4. Textos literales con `eslint-plugin-i18next`

Se usa `i18next/no-literal-string` en modo `jsx-text-only`, más los atributos `aria-label`, `title`, `placeholder` y `alt`. Solo aplica a `src/**/*.tsx`, excluidos los tests. Las cadenas no visibles (clases de Tailwind, claves, `role`) no se marcan en ese modo.

Las claves se tipan con *module augmentation* de i18next (`CustomTypeOptions.resources` a partir de `es.json`). Así una clave inexistente es un error de `tsc`, sin plugin extra.

Alternativa considerada: `react/jsx-no-literals`, de `eslint-plugin-react`, que es una dependencia mayor solo para esta regla.

Dependencia de desarrollo nueva.

### D5. Desactivaciones controladas con `@eslint-community/eslint-plugin-eslint-comments`

Se activan:
- `eslint-comments/require-description` en `error`;
- `eslint-comments/no-restricted-disable` para `boundaries/*` e `i18next/*`;
- `linterOptions.reportUnusedDisableDirectives: "error"` (nativo).

Así se aplica en el front el guardrail global «no se desactivan linters para hacer pasar algo».

Dependencia de desarrollo nueva.

### D6. Cliente generado versionado y comprobado en `lint`

- `pnpm generate:api` ejecuta `openapi-typescript ../docs/contracts/openapi.yaml -o src/api/schema.gen.ts`.
- `src/api/client.ts` crea el cliente de `openapi-fetch` con `getApiBaseUrl()`. Más adelante, #28 añadirá el middleware del token.
- `pnpm check:api` genera en un directorio temporal y compara byte a byte con `src/api/schema.gen.ts`. Si difieren, sale con error y el mensaje pide ejecutar `pnpm generate:api`. Es un script TypeScript en `scripts/check-api.ts` con lógica pura testeada.
- `lint` pasa a ser `eslint . && prettier --check . && pnpm check:api`. Así la CI lo valida sin tocar workflows.
- `schema.gen.ts` se excluye de ESLint y de la cobertura, y se ejecuta Prettier sobre él al generarlo.

Por qué se versiona en lugar de generarse en el build: `typecheck` y el hook de Claude funcionan sin un paso previo, y los cambios de contrato se ven en el diff de la PR.

Consecuencia: un cambio que regenere `openapi.yaml` desde el back deja el cliente desactualizado y la CI del front falla hasta que una tarea de `front` ejecute `pnpm generate:api`. Es intencionado (el contrato manda) y se documenta en el ADR y en `front/AGENTS.md`.

El `pre-commit` no comprueba el cliente en commits que solo tocan `docs/contracts/`, para no obligar a mezclar carpetas en un commit.

Dependencias nuevas:
- `openapi-fetch` (producción, ~6 kB): cliente tipado sin generación de código en tiempo de ejecución;
- `openapi-typescript` (desarrollo).

Ambas son las que `front/AGENTS.md` ya declaraba.

### D7. React Router, TanStack Query y la página no encontrada

- Se instala `react-router` (v7, modo librería) con `createBrowserRouter`. Rutas: `/` → `features/home/HomePage` y `*` → `app/NotFoundPage`.
- Se instala `@tanstack/react-query`, con un `QueryClient` creado por una fábrica en `app/` (`createQueryClient`), para que los tests creen uno nuevo con `retry: false`.
- El hook `usePing` (en `api/`) usa `retry: false`, para conservar el comportamiento visible actual: el error se muestra en cuanto falla. El escenario e2e de «API responde 500» lo verifica.
- `ApiStatus` y `HomePage` pasan a `features/home/`. El estado sigue siendo una unión discriminada derivada del resultado de la query. Se elimina `src/lib/api.ts` y se conserva `lib/config.ts`.
- El hosting ya reescribe cualquier ruta a `index.html`, y el `<title>` sigue siendo `Turnix`, así que los escenarios de ruta profunda de `web-hosting` y `continuous-delivery` se siguen cumpliendo.

Dependencias de producción nuevas, ya declaradas en el stack: `react-router` y `@tanstack/react-query`.

### D8. Arnés de tests: MSW y `renderWithProviders`

- `test/msw/server.ts` usa `setupServer` y `test/msw/handlers.ts` define handlers por defecto tipados con el contrato (por ejemplo, `getPing` → pong).
- `test/setup.ts` arranca el servidor con `onUnhandledRequest: 'error'`, lo resetea tras cada test y lo cierra al final.
- `test/renderWithProviders.tsx` monta `MemoryRouter` (con `route` inicial opcional), un `QueryClient` nuevo por test e i18n.
- Los tests existentes de `ApiStatus` dejan de mockear el módulo y pasan a usar MSW. `lib/api.test.ts` desaparece con `lib/api.ts`, y sus casos (estado no 2xx, cuerpo inesperado) se trasladan a los tests de `usePing`.

Dependencia de desarrollo nueva: `msw` (ya declarada en el stack).

### D9. Cobertura con `@vitest/coverage-v8`

`test` pasa a ser `vitest run --coverage`. Configuración:
- `include: ['src/**']`;
- `exclude`: `src/api/schema.gen.ts`, `src/main.tsx`, `src/test/**`, `**/*.d.ts` y `**/*.test.*`;
- `thresholds`: 80 en `lines`, `branches`, `functions` y `statements`.

`scripts/` no entra en la cobertura: su test ya existe y no forma parte del bundle.

Alternativa considerada: `istanbul`, más lento y sin ventaja aquí. Dependencia de desarrollo nueva.

### D10. Presupuesto de bundle con un script propio

- Se activa `build.manifest: true` en Vite.
- `scripts/check-bundle-size.ts` lee `dist/.vite/manifest.json`, recorre desde la entrada `index.html` sus `imports` estáticos (no los `dynamicImports`), comprime cada JS con `zlib.gzipSync` y suma.
- Si la suma supera 250 kB (`256000` bytes), sale con código 1 y el mensaje «JS inicial: X kB gzip (límite 250 kB)». Si no, imprime el tamaño.
- La lógica (recorrido del manifiesto y comparación) es una función pura con test en `scripts/check-bundle-size.test.ts`, que ya incluye Vitest.
- `build` pasa a ser `tsc -b && vite build && node --experimental-strip-types scripts/check-bundle-size.ts`. Node 22 con *type stripping*, sin dependencias.

Alternativas consideradas:
- `size-limit`: dependencia y configuración extra para una suma.
- `bundlesize`: sin mantenimiento.

Medición de referencia esperada: React + React DOM + router + query + i18next ≈ 110–130 kB gzip. Deja margen para Firebase Auth (#28).

### D11. Validación local: `pre-commit` y hook de Claude

- **`pre-commit`**:
  - Se reestructura en bloques independientes: rama protegida → contrato del back (si toca `back/` u `openapi.yaml`) → front (si toca `front/`).
  - El bloque del front exige `pnpm` en el `PATH` y ejecuta `pnpm --dir "$top/front" lint` y `pnpm --dir "$top/front" typecheck`. Si falla, muestra cuál.
  - Igual que el bloque del back, comprueba el árbol de trabajo, no solo el índice (limitación ya documentada).
  - El test `.githooks/tests/pre-commit_test.sh` se amplía con un `pnpm` falso que registra sus invocaciones.
- **Hook de Claude**:
  - `.claude/settings.json` declara un hook `PostToolUse` con `matcher: "Edit|Write|MultiEdit"` que ejecuta `.claude/hooks/front-lint.sh`.
  - El script lee el JSON de stdin con `node` (ya requisito del front), extrae `tool_input.file_path` y actúa solo si el fichero está bajo `front/`, termina en `.ts` o `.tsx` y no es `schema.gen.ts`.
  - Ejecuta `pnpm --dir front exec eslint --no-warn-ignored <fichero>`. Si falla, escribe la salida en stderr y sale con código 2, de modo que Claude Code se la muestra al agente como bloqueo.
  - Sin `front/node_modules`, avisa por stderr y sale con 0.
  - Test con un `pnpm` falso en `.claude/hooks/tests/front-lint_test.sh`, más `shellcheck`.

Alternativa considerada: ejecutar `typecheck` en el hook. Se descarta porque tarda varios segundos por edición. El tipado se valida en el `pre-commit` y en la CI.

### D12. Documentación y harness

- **ADR 0004** «Arquitectura del front: capas, fronteras y validación automática» (`docs/adr/0004-arquitectura-front.md`): D1–D11 en formato ADR, en estado *aceptado* tras el merge.
- **`docs/architecture.md`**: sección breve con el diagrama de capas en Mermaid y enlace al ADR.
- **`front/AGENTS.md`**, reescrito por el agente de `front`:
  - estructura real;
  - matriz de capas;
  - tabla «regla → validación (lint / typecheck / test / build / pre-commit / hook / revisión humana)»;
  - stack con estado (instalado / «se instala con la primera funcionalidad que lo use»: Radix UI, react-hook-form + zod, date-fns, Firebase Auth en #28);
  - comandos reales (`generate:api`, `check:api`);
  - receta TDD por tipo de unidad, con `renderWithProviders` y MSW;
  - aviso de regenerar el cliente cuando cambie el contrato.
- **`AGENTS.md` raíz**: en «Git: GitFlow obligatorio» se añade el bloque front del `pre-commit` y el hook de Claude.

## Risks / Trade-offs

- [ESLint con información de tipos es lento en el hook de Claude (~2–5 s por edición)] → Se lanza solo sobre el fichero editado. Si resulta molesto, se puede pasar a solo las reglas sin tipos en otro cambio.
- [El umbral del 80 % empuja a escribir tests de relleno] → Se mide sobre `src/` sin el código generado. La revisión humana sigue juzgando la calidad de los tests.
- [Los commits que tocan `front/` necesitan `pnpm install`] → El mensaje del hook lo explica, igual que ocurre con `uv` en el back.
- [Un cambio del contrato desde el back rompe la CI del front] → Es intencionado. Se documenta y se recuerda en `front/AGENTS.md`, y los cambios que toquen el contrato añaden la tarea de front.
- [Cambian las versiones mayores de `eslint-plugin-boundaries` o de i18next] → Los tests de reglas de `tests/lint/` (tareas 2.2–2.5) ejecutan ESLint sobre fixtures y detectan si una actualización deja de reportar.
- [La página «no encontrada» cambia lo que ve quien abre una ruta inexistente: antes veía la portada] → No hay rutas reales todavía. El e2e se ajusta y el `<title>` no cambia.

## Migration Plan

Sin migración de datos. El cambio se integra con la PR. Los desarrolladores ejecutan `pnpm install` en `front/` tras el merge. La vuelta atrás es revertir la PR.

## Desviaciones durante la implementación

Ajustes respecto a las decisiones anteriores, necesarios para las versiones instaladas. No cambian el comportamiento especificado:

- **D2**:
  - En `eslint-plugin-boundaries` 7.4, `boundaries/element-types` está obsoleta; se usa su sustituta, `boundaries/dependencies`, con la misma matriz.
  - El plugin necesita un resolver para `.ts` y para el alias `@/`. Se añade `front/eslint-import-resolver.ts` (~40 líneas) en lugar de la dependencia `eslint-import-resolver-typescript`.
  - Los tests y `test/` se modelan como categoría «test» del plugin en lugar de como *element type* propio, con los mismos permisos.
- **D3**:
  - `console` se prohíbe con `no-restricted-globals` en lugar de `no-console`, para dar el mensaje en español.
  - El mensaje de `@typescript-eslint/ban-ts-comment` es fijo y en inglés.
- **D4**: se usa `i18next/no-literal-string` en modo `jsx-only`, limitado a los atributos `aria-label`, `title`, `placeholder` y `alt`, porque `jsx-text-only` ignora todos los atributos. `className` y `role` no se marcan.
- **D5**: `lint` es `eslint . && pnpm format:check && pnpm check:api`. `format:check` envuelve `prettier --check` y añade el aviso «ejecuta pnpm format».
- **D7**: se usa `BrowserRouter` con un componente compartido `AppRoutes` (en `app/AppRouter.tsx` y `app/AppRoutes.tsx`) en lugar de `createBrowserRouter`, para que los tests reutilicen las mismas rutas bajo `MemoryRouter`. Se fija `react-router@^7`, porque la v8 exige React 19.
- **D8**: en MSW 3, la opción `onUnhandledRequest` pasa a llamarse `onUnhandledFrame: 'error'`.
- **D6, pendiente de vigilar**: `openapi-typescript` 7.13 está en modo mantenimiento y declara como *peer* TypeScript 5, mientras el front usa TS 6. Hoy genera correctamente. Si deja de hacerlo, se revisará la herramienta en otro cambio.
