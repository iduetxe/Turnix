# ADR 0004 — Arquitectura del front: capas, fronteras y validación automática

## Estado

Aceptado (diciembre 2026). Cambio de OpenSpec `front-harness` (issue #33).

## Contexto

- [`front/AGENTS.md`](../../front/AGENTS.md) describía cómo debe programarse el front (capas, `features/*` que no se importan entre sí, textos solo desde i18n, nada de `localStorage`, cliente de API generado…), pero casi nada se comprobaba de forma automática: la única regla que hacía fallar `pnpm lint` era `no-explicit-any`. Un agente podía saltarse cualquier regla sin que ninguna comprobación lo detectase.
- El harness prometía piezas que no existían (`pnpm generate:api`, cliente generado, React Router, TanStack Query, MSW, `renderWithProviders`), y el ping de la página inicial usaba tipos escritos a mano en `src/lib/api.ts`.
- Las primeras funcionalidades reales están a punto de llegar (autenticación del front en #28 y las pantallas del MVP). Conviene que todas nazcan sobre la misma estructura y las mismas validaciones.
- Las comprobaciones del front en CI las define `front-checks.yml` (ver [arquitectura §7](../architecture.md#7-despliegue-continuo)), que ejecuta `pnpm lint`, `typecheck`, `test`, `build` y `test:e2e`. Los workflows de `.github/` son responsabilidad de `arch/` y este cambio no los toca: toda validación nueva tiene que colgar de esos cinco comandos.
- El PRD (§6) pide una aplicación web responsive, accesible y en español; la [arquitectura](../architecture.md) fija el front como SPA en Firebase Hosting que consume la API del back descrita en [`docs/contracts/openapi.yaml`](../contracts/openapi.yaml).

## Decisión

### 1. Capas de `front/src/` y matriz de dependencias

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

La capa `auth/` queda reservada para Firebase Auth, la sesión, las guardas de ruta y el middleware del token en `api/client.ts`.

> **Nota (posterior a la aceptación):** la capa `auth/` la implementa el cambio de OpenSpec `front-auth` (issue #28), sin modificar esta decisión ni su matriz de dependencias. Lo que contiene y cómo funciona la sesión está en [arquitectura §8.1](../architecture.md#81-sesión-y-acceso-en-el-front) y en [`front/AGENTS.md`](../../front/AGENTS.md).

| Desde \ puede importar | app | api | auth | features (misma) | features (otra) | components | i18n | lib | test |
|---|---|---|---|---|---|---|---|---|---|
| `app` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ |
| `features/X` | ✘ | ✔ | ✔ | ✔ | ✘ | ✔ | ✔ | ✔ | ✘ |
| `auth` | ✘ | ✔ | ✔ | — | ✘ | ✘ | ✔ | ✔ | ✘ |
| `components` | ✘ | ✘ | ✘ | — | ✘ | ✔ | ✔ | ✔ | ✘ |
| `api` | ✘ | ✔ | ✘ | — | ✘ | ✘ | ✘ | ✔ | ✘ |
| `i18n` | ✘ | ✘ | ✘ | — | ✘ | ✘ | ✔ | ✘ | ✘ |
| `lib` | ✘ | ✘ | ✘ | — | ✘ | ✘ | ✘ | ✔ | ✘ |

- Los tests (`*.test.ts(x)`) y la capa `test/` tienen los mismos permisos que su capa y, además, pueden importar de `test/`. Ningún fichero de producción importa de `test/`.
- Los paquetes externos (React, react-i18next…) no son capas; su uso lo restringen las reglas del punto 2.
- `main.tsx` es el único fichero suelto de `src/` (además de los ficheros de declaración de tipos) y puede importar de `app` e `i18n`.
- Entre capas se importa con el alias `@/` (configurado en `tsconfig.app.json` y en Vite); dentro de una misma capa, con rutas relativas.

### 2. Reglas no negociables y cómo se valida cada una

| Regla | Herramienta | Comando que falla |
|---|---|---|
| Fronteras entre capas según la matriz anterior (una `feature` no importa de otra, `components/` no importa de `api/`, producción no importa de `test/`…) | `eslint-plugin-boundaries`: `boundaries/dependencies` en `error`, con un resolver propio (`front/eslint-import-resolver.ts`) para `.ts` y el alias `@/`. Cada capa es un *element type*; `features` se captura por nombre (`features/*`) para distinguir «misma» de «otra» funcionalidad. `test/` y los `*.test.ts(x)` son una categoría «test» con los permisos de su capa más `test`. `boundaries/no-private` no se activa. | `pnpm lint` |
| Ningún fichero de `src/` fuera de las capas definidas | `boundaries/no-unknown-files` en `error` | `pnpm lint` |
| Sin `console` | `no-restricted-globals` (`console`) en `error`, con mensaje en español | `pnpm lint` |
| Sin `localStorage` ni `sessionStorage` | `no-restricted-globals` y `no-restricted-properties` (`window.localStorage`, `window.sessionStorage`) | `pnpm lint` |
| `fetch` solo en `api/` (y en `test/`) | `no-restricted-globals` con override por carpeta | `pnpm lint` |
| Sin `dangerouslySetInnerHTML` ni `export default` | `no-restricted-syntax` | `pnpm lint` |
| `new Date` y `Date.now` solo en `lib/` | `no-restricted-syntax` fuera de `lib/` | `pnpm lint` |
| Firebase (`firebase`, `firebase/*`) solo en `auth/`; `openapi-fetch` solo en `api/` | `no-restricted-imports` | `pnpm lint` |
| Sin `@ts-ignore`; `@ts-expect-error` solo con descripción | `@typescript-eslint/ban-ts-comment` | `pnpm lint` |
| Textos visibles solo desde i18n (texto JSX y atributos `aria-label`, `title`, `placeholder` y `alt`) | `eslint-plugin-i18next`: `i18next/no-literal-string` en modo `jsx-only`, limitado a esos atributos, solo en `src/**/*.tsx` sin tests. Las cadenas no visibles (clases de Tailwind, claves, `role`) no se marcan. | `pnpm lint` |
| Las claves de traducción existen en `es.json` | *Module augmentation* de i18next (`CustomTypeOptions.resources` a partir de `es.json`) | `pnpm typecheck` |
| Desactivar una regla exige justificación tras `--`; las reglas de fronteras, estructura y textos literales no se pueden desactivar; una directiva que no desactiva nada es un error | `@eslint-community/eslint-plugin-eslint-comments`: `eslint-comments/require-description` y `eslint-comments/no-restricted-disable` (`boundaries/*`, `i18next/*`); `linterOptions.reportUnusedDisableDirectives: "error"` | `pnpm lint` |
| Formato uniforme | `prettier --check .` | `pnpm lint` |
| Cliente de API generado al día con el contrato | `pnpm check:api` (punto 3) | `pnpm lint` |
| Tests unitarios sin red real | MSW con `onUnhandledFrame: 'error'` (MSW 3) en `test/setup.ts` | `pnpm test` |
| Cobertura mínima del 80 % en líneas, ramas, funciones y sentencias de `src/` | `@vitest/coverage-v8` con `thresholds` a 80; se excluyen `src/api/schema.gen.ts`, `src/main.tsx`, `src/test/**`, `**/*.d.ts` y `**/*.test.*`. `scripts/` no entra en la cobertura. | `pnpm test` (`vitest run --coverage`) |
| JavaScript inicial ≤ 250 kB gzip (`256000` bytes) | `scripts/check-bundle-size.ts`: lee `dist/.vite/manifest.json` (`build.manifest: true`), recorre desde la entrada `index.html` sus `imports` estáticos (no los `dynamicImports`), comprime cada JS con `zlib.gzipSync` y suma. Si se supera, sale con error y el mensaje «JS inicial: X kB gzip (límite 250 kB)». | `pnpm build` |

> **Nota (posterior a la aceptación):** la fila «Sin `localStorage` ni `sessionStorage`» la enmienda el [ADR 0005](0005-datos-visualizacion-almacenamiento-navegador.md) (cambio de OpenSpec `navigation-layout`, issue #43): se permiten para datos de visualización, solo desde un módulo de `lib/`, y el lint los sigue rechazando en el resto del código. El resto de esta decisión no cambia.

Todos los mensajes de las reglas propias están en español y nombran la alternativa permitida.

Excepciones:
- Los ficheros de configuración de la raíz de `front/` (`vite.config.ts`, `eslint.config.ts`, `playwright.config.ts`) quedan fuera de la regla de `export default`, porque sus herramientas la exigen.
- `scripts/` y `tests/` quedan fuera de las reglas de capas. `scripts/` puede usar `console`, porque sus mensajes son su salida; `tests/` no.
- Quedan como **revisión humana**, sin validación automática: «un componente por fichero», la nomenclatura del [glosario](../glossary.md) y la calidad de los tests. La accesibilidad se sigue midiendo con axe en los tests e2e (`pnpm test:e2e`), no en los unitarios.

### 3. Cliente de API generado y versionado

- `pnpm generate:api` ejecuta `openapi-typescript ../docs/contracts/openapi.yaml -o src/api/schema.gen.ts` y formatea el resultado con Prettier.
- `src/api/client.ts` crea el cliente de `openapi-fetch` con `getApiBaseUrl()`. Los hooks de TanStack Query de cada operación viven en `api/` (p. ej. `usePing`).
- `schema.gen.ts` **se versiona** en el repositorio y se excluye de ESLint y de la cobertura.
- `pnpm check:api` (`scripts/check-api.ts`) genera el cliente en un directorio temporal y lo compara byte a byte con `src/api/schema.gen.ts`. Si difieren, falla con un mensaje que pide ejecutar `pnpm generate:api`.
- `lint` pasa a ser `eslint . && prettier --check . && pnpm check:api`, de modo que la CI lo valida sin cambiar workflows.

### 4. Validación en tres momentos

1. **Al editar** (agentes de Claude Code): `.claude/settings.json` declara un hook `PostToolUse` con `matcher: "Edit|Write|MultiEdit"` que ejecuta `.claude/hooks/front-lint.sh`.
   - Solo actúa sobre ficheros `.ts` o `.tsx` bajo `front/`, salvo `schema.gen.ts`.
   - Ejecuta `pnpm --dir front exec eslint --no-warn-ignored <fichero>`. Si hay errores, los escribe en stderr y sale con código 2, de modo que el agente los recibe como bloqueo y los corrige al momento.
   - Sin `front/node_modules`, avisa de que hay que ejecutar `pnpm install` y no bloquea.
   - No ejecuta `typecheck`, porque tardaría varios segundos por edición; el tipado se valida en el commit y en la PR.
2. **Al hacer commit**: `.githooks/pre-commit` se organiza en bloques independientes (rama protegida → contrato del back si se toca `back/` u `openapi.yaml` → front si se toca `front/`). El bloque del front exige `pnpm` en el `PATH` y ejecuta `pnpm --dir "$top/front" lint` y `pnpm --dir "$top/front" typecheck`; si falla, indica cuál. Igual que el bloque del back, comprueba el árbol de trabajo, no solo el índice. Los commits que no tocan `front/` no ejecutan estas comprobaciones; en particular, un commit que solo toca `docs/contracts/` no comprueba el cliente generado, para no obligar a mezclar carpetas en un commit.
3. **En la Pull Request**: `front-checks.yml` (reutilizado por `ci.yml` y por `deploy-front.yml`) ejecuta `pnpm lint`, `typecheck`, `test`, `build` y `test:e2e`. Como todas las validaciones anteriores cuelgan de esos comandos, la CI las aplica sin modificar ningún workflow.

## Alternativas consideradas

- **`no-restricted-imports` de ESLint para las fronteras.** No puede expresar «cualquier otra funcionalidad salvo la propia» sin una entrada por funcionalidad. Descartada.
- **`dependency-cruiser` para las fronteras.** Es otra herramienta, con su propio comando y su propia configuración, y no da avisos en el editor ni en el hook de Claude. Descartada.
- **`react/jsx-no-literals` (`eslint-plugin-react`) para los textos literales.** Añade una dependencia mayor solo para esta regla. Descartada en favor de `eslint-plugin-i18next`.
- **Generar el cliente de API en el build en lugar de versionarlo.** `typecheck` y el hook de Claude necesitarían un paso previo, y los cambios del contrato no se verían en el diff de la PR. Descartada.
- **`istanbul` para la cobertura.** Más lento y sin ventaja aquí. Descartada en favor de `@vitest/coverage-v8`.
- **`size-limit` o `bundlesize` para el presupuesto de bundle.** `size-limit` añade dependencia y configuración para una suma; `bundlesize` no tiene mantenimiento. Descartadas en favor de un script propio sin dependencias (Node 22 con *type stripping*).
- **Ejecutar `typecheck` en el hook de Claude.** Tarda varios segundos por edición. Descartada: el tipado se valida en el `pre-commit` y en la CI.

## Consecuencias

- **Positivas**
  - Cada regla no negociable del front tiene una validación automática que falla, o está marcada explícitamente como revisión humana.
  - Un agente recibe el fallo en cuanto edita un fichero, otra vez al hacer commit y, en último término, en la PR, sin que la CI haya tenido que cambiar.
  - El front deja de tener tipos de la API escritos a mano: el contrato manda y sus cambios se ven en el diff de la PR.
  - Las nuevas funcionalidades (empezando por #28) nacen sobre la misma estructura, el mismo arnés de tests (`renderWithProviders` y MSW) y las mismas comprobaciones.
- **Negativas / a vigilar**
  - **Un cambio de contrato exige regenerar el cliente.** Cualquier cambio que modifique `docs/contracts/openapi.yaml` (p. ej. regenerado desde el back) deja el cliente desactualizado, y la CI del front falla hasta que una tarea de `front` ejecute `pnpm generate:api`. Es intencionado; los cambios de OpenSpec que toquen el contrato deben incluir esa tarea de `front`.
  - Los commits que tocan `front/` necesitan `pnpm` y las dependencias del front instaladas (`pnpm install`), igual que los del back necesitan `uv`.
  - ESLint con información de tipos tarda unos segundos por edición en el hook de Claude; se lanza solo sobre el fichero editado. Si resulta molesto, puede limitarse a las reglas sin tipos en otro cambio.
  - El umbral del 80 % puede empujar a escribir tests de relleno; la revisión humana sigue juzgando la calidad de los tests.
  - Una actualización mayor de `eslint-plugin-boundaries` o de i18next podría dejar de reportar alguna regla; los tests de reglas de `front/tests/lint/` lo detectan.
  - Nuevas dependencias del front: de producción `react-router`, `@tanstack/react-query` y `openapi-fetch`; de desarrollo `openapi-typescript`, `msw`, `@vitest/coverage-v8`, `eslint-plugin-boundaries`, `eslint-plugin-i18next` y `@eslint-community/eslint-plugin-eslint-comments`. Justificadas en el `design.md` del cambio.
