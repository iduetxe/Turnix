# Tasks

Orden de ejecución:
- **1 (docs)**, **2 (front)** y **3 (repo)** son independientes y pueden lanzarse en paralelo. No se modifica ningún contrato de `docs/contracts/`, así que no hay una tarea de contrato previa.
- **4** es la verificación integral del orquestador y depende de todo lo anterior.

Ciclo TDD en cada tarea de `front` y `repo`: escribir el test → ejecutarlo y ver **RED** → implementar lo mínimo → ver **GREEN**.

Comandos de test:
- `front`: `pnpm exec vitest run <ruta>` durante el ciclo y `pnpm test` al cerrar la tarea.
- `repo`: `sh <test>.sh` y `shellcheck`.

## 1. docs — ADR y arquitectura (sin dependencias) — spec `web-architecture`

- [x] 1.1 Redactar `docs/adr/0004-arquitectura-front.md`. — verificado: enlaces relativos resuelven; coherente con design D1–D11
  - Formato de `docs/AGENTS.md`: Contexto, Decisión, Alternativas consideradas, Consecuencias, Estado *aceptado*.
  - Contenido: capas de `front/src/` y matriz de dependencias (design D1), reglas no negociables y su validación (D2–D5, D9, D10), cliente generado versionado y la consecuencia de que un cambio del contrato exige `pnpm generate:api` (D6), y validación local en `pre-commit` y en el hook de Claude (D11).
  - Verificación: los enlaces relativos resuelven y el texto coincide con `design.md`. No documenta nada fuera de este cambio: lo que falte se marca como *Pendiente*, por ejemplo `auth/` → #28.
- [x] 1.2 Añadir a `docs/architecture.md` la sección «Arquitectura del front»: diagrama Mermaid de capas y dependencias permitidas, los tres momentos de validación (edición, commit, PR) y enlaces al ADR 0004 y a `front/AGENTS.md`. Verificación: el Mermaid es válido, los enlaces resuelven y no contradice la tabla de despliegue de §2. — verificado: sección §8 con Mermaid; enlaces resuelven

## 2. front — Base técnica, reglas y validaciones (sin dependencias) — spec `web-architecture`

- [x] 2.1 Dependencias y configuración base (D2–D10). — verificado: install --frozen-lockfile y batería existente en verde
  - Añadir:
    - de producción: `react-router`, `@tanstack/react-query` y `openapi-fetch`;
    - de desarrollo: `openapi-typescript`, `msw`, `@vitest/coverage-v8`, `eslint-plugin-boundaries`, `eslint-plugin-i18next` y `@eslint-community/eslint-plugin-eslint-comments`.
  - Configurar el alias `@/` en `tsconfig.app.json` y en Vite.
  - Activar `build.manifest: true`.
  - Añadir `tests/lint/` al `include` de Vitest y al de `tsconfig.node.json` (o equivalente).
  - Verificación: `pnpm install --frozen-lockfile` tras actualizar el lockfile, y `pnpm lint && pnpm typecheck && pnpm test && pnpm build` siguen en verde sin cambios de comportamiento. Es una tarea de andamiaje: su test es la batería existente en verde.
- [x] 2.2 Estructura y fronteras entre capas (D1, D2). — test: front/tests/lint/boundaries.test.ts
  - Test unitario `tests/lint/boundaries.test.ts`: ejecuta la API de Node de ESLint con la configuración real sobre fixtures en una raíz de prueba con la estructura `src/<capa>/…`. Las importaciones deben resolverse a ficheros reales; si las fixtures viven en `tests/lint/fixtures/`, se excluyen del lint, de `tsc` y de la cobertura normales.
  - Comprueba:
    - (a) `src/utils/format.ts` → `boundaries/no-unknown-files`;
    - (b) `features/requests` importa de `features/roster-editor` → `boundaries/dependencies`;
    - (c) `components` importa de `api` → error;
    - (d) `lib` importa de `features` → error;
    - (e) un fichero de producción importa de `test/` → error;
    - (f) `features/home` importa de `components`, `lib` e `i18n`, y su `.test.tsx` importa de `test/` → sin errores.
  - Ciclo: RED → configurar `eslint-plugin-boundaries` en `eslint.config.ts` con la matriz de D1 → GREEN, y `pnpm lint` en verde sobre el código real.
- [x] 2.3 Construcciones prohibidas (D3). — test: front/tests/lint/forbidden.test.ts
  - Test unitario `tests/lint/forbidden.test.ts` (mismo mecanismo que 2.2). Comprueba que se reportan:
    - (a) `localStorage.setItem` y `window.sessionStorage` en `features/`;
    - (b) `console.log` en `components/`;
    - (c) `dangerouslySetInnerHTML`;
    - (d) `fetch(` en `features/`, y no en `api/`;
    - (e) `import … from 'firebase/auth'` en `features/`, y no en `auth/`;
    - (f) `new Date()` y `Date.now()` en `features/`, y no en `lib/`;
    - (g) `export default` en `components/`, y no en `vite.config.ts`;
    - (h) `// @ts-ignore`;
    - (i) `import … from 'openapi-fetch'` fuera de `api/`.
  - Cada mensaje está en español y nombra la alternativa.
  - Ciclo: RED → reglas nativas en `eslint.config.ts` → GREEN.
- [x] 2.4 Textos visibles solo desde i18n (D4). — test: front/tests/lint/i18n.test.ts + front/src/i18n/keys.test.ts (typecheck)
  - Test unitario `tests/lint/i18n.test.ts`:
    - (a) `<p>Guardar cambios</p>` en `features/` → `i18next/no-literal-string`;
    - (b) `aria-label="Cerrar"` → error;
    - (c) `className="text-sm"` y `role="status"` → sin error;
    - (d) un `*.test.tsx` con `getByText('Entorno: dev')` → sin error.
  - Tipar las claves con `CustomTypeOptions` a partir de `es.json`. Su test es un fichero `src/i18n/keys.test-d.ts`, o un test con `// @ts-expect-error -- clave inexistente` sobre `t('app.titel')`, que hace fallar `pnpm typecheck` si la clave pasara a ser válida.
  - Ciclo: RED → configurar el plugin y los tipos → GREEN, y `pnpm typecheck` en verde.
- [x] 2.5 Desactivaciones controladas y formato (D5). — test: front/tests/lint/disable-directives.test.ts + front/tests/lint/format.test.ts
  - Test unitario `tests/lint/disable-directives.test.ts`:
    - (a) `eslint-disable-next-line` sin `-- motivo` → `eslint-comments/require-description`;
    - (b) `eslint-disable-next-line boundaries/dependencies -- motivo` → `eslint-comments/no-restricted-disable`;
    - (c) una directiva que no desactiva nada → error de directiva sin uso.
  - Cambiar `lint` a `eslint . && prettier --check .` (la comprobación del cliente se añade en 2.6) y formatear lo que haga falta.
  - Verificación: GREEN, y `pnpm lint` falla al desformatear un fichero y vuelve a verde tras `pnpm format`.
- [x] 2.6 Cliente de API generado y su comprobación (D6). — test: front/scripts/check-api.test.ts
  - Test unitario `scripts/check-api.test.ts` de la lógica pura de `scripts/check-api.ts`: dado el contenido generado y el versionado, (a) si son iguales → éxito; (b) si difieren → error con un mensaje que contiene `pnpm generate:api`.
  - Ciclo: RED → implementar los scripts `generate:api` (`openapi-typescript` → `src/api/schema.gen.ts`, formateado con Prettier) y `check:api` → GREEN.
  - Generar y versionar `src/api/schema.gen.ts`, excluirlo de ESLint y añadir `&& pnpm check:api` a `lint`.
  - Verificación manual: editar a mano `schema.gen.ts` hace fallar `pnpm lint` con el mensaje de regeneración; deshacer.
- [x] 2.7 Arnés de tests: MSW y `renderWithProviders` (D8). — test: front/src/test/msw/server.test.ts + front/src/test/renderWithProviders.test.tsx
  - Test unitario `src/test/msw/server.test.ts`: (a) un `fetch` a una URL sin handler rechaza (`onUnhandledRequest: 'error'`); (b) el handler por defecto de `GET /api/v1/ping` responde `{"message":"pong","version":…}`.
  - Test `src/test/renderWithProviders.test.tsx`: renderiza un componente que usa `useTranslation`, `useLocation` y `useQueryClient` con una ruta inicial dada.
  - Ciclo: RED → implementar `test/msw/{server,handlers}.ts`, `test/renderWithProviders.tsx` y el arranque, reset y cierre en `test/setup.ts` → GREEN.
- [x] 2.8 Cliente y hook del ping con TanStack Query (D6, D7). — test: front/src/api/ping.test.ts
  - Test unitario `src/api/ping.test.ts(x)` con `renderHook` y MSW:
    - (a) loading → success con `version`;
    - (b) HTTP 500 → error sin reintentos (una sola petición);
    - (c) cuerpo inesperado → error, conservando la protección de forma que hoy tiene `lib/api.ts`;
    - (d) la URL usa `VITE_API_BASE_URL` sin doble barra.
  - Ciclo: RED → implementar `api/client.ts` (openapi-fetch con `getApiBaseUrl()`) y `api/ping.ts` (`usePing`, `retry: false`) → GREEN.
  - Eliminar `src/lib/api.ts` y `src/lib/api.test.ts`. Todos sus casos quedan cubiertos en `api/ping.test.ts` o en `lib/config.test.ts`.
- [x] 2.9 Router, providers, funcionalidad `home` y página no encontrada (D1, D7). — test: front/src/features/home/*.test.tsx + front/src/app/*.test.tsx + front/tests/e2e/home.spec.ts
  - Tests unitarios con `renderWithProviders` y MSW:
    - (a) `features/home/ApiStatus.test.tsx`: los 3 estados de `web-api-status` con textos exactos;
    - (b) `features/home/HomePage.test.tsx`: encabezado `Turnix` y entorno;
    - (c) `app/NotFoundPage.test.tsx`: en `/cualquier/ruta` se ven el encabezado de nivel 1 «Página no encontrada» y el enlace «Volver al inicio», y al pulsarlo con `userEvent` aparece el encabezado `Turnix`;
    - (d) `app/App.test.tsx`: el título del documento sigue siendo `Turnix`.
  - Ciclo: RED → mover `HomePage` y `ApiStatus` a `features/home/`, crear `app/AppProviders.tsx`, `app/createQueryClient.ts`, `app/router.tsx` y `app/NotFoundPage.tsx`, añadir los textos a `es.json` y montar en `main.tsx` → GREEN.
  - Actualizar `tests/e2e/home.spec.ts`: la ruta profunda muestra «Página no encontrada» y su enlace lleva a la portada, y se añade axe para la página no encontrada a 375 y 1280 px. Verificación: `pnpm test:e2e` en verde.
- [x] 2.10 Cobertura mínima (D9). — verificado: umbral 101 falla; cobertura 98.1 % líneas / 95.7 % ramas
  - Configurar la cobertura en `vite.config.ts` con umbrales de 80 en las cuatro métricas y las exclusiones de D9, y cambiar `test` a `vitest run --coverage`.
  - Verificación (el test es el propio umbral): `pnpm test` en verde. Al poner temporalmente un umbral de 101, `pnpm test` falla con el mensaje de umbral no alcanzado; se deshace. Informe con la cobertura medida.
- [x] 2.11 Presupuesto de bundle (D10). — test: front/scripts/check-bundle-size.test.ts; JS inicial 86.3 kB gzip
  - Test unitario `scripts/check-bundle-size.test.ts` de la lógica pura con un manifiesto ficticio:
    - (a) suma la entrada y sus `imports` estáticos e ignora los `dynamicImports`;
    - (b) 262 kB > 250 kB → error con el mensaje «JS inicial: 262 kB gzip (límite 250 kB)»;
    - (c) 120 kB → éxito con el tamaño.
  - Ciclo: RED → implementar `scripts/check-bundle-size.ts` y encadenarlo en `build` → GREEN.
  - Verificación: `pnpm build` en verde e imprime el tamaño real del JS inicial (anotarlo en el informe).
- [x] 2.12 Harness del front (D12). Reescribir `front/AGENTS.md`: — verificado: comandos documentados existen; cada regla con test o revisión humana
  - estructura real y matriz de capas;
  - tabla «regla → cómo se valida» (lint / typecheck / test / build / pre-commit / hook de Claude / revisión humana);
  - stack con estado: instalado / «se instala con la primera funcionalidad que lo use» (Radix UI, react-hook-form + zod, date-fns), y Firebase Auth → #28;
  - comandos reales (`generate:api`, `check:api`, cobertura, presupuesto);
  - receta TDD por tipo de unidad, con `renderWithProviders` y MSW;
  - aviso de regenerar el cliente cuando cambie `openapi.yaml`.

  Actualizar también `front/README.md` (comandos, estructura y variables). Verificación: cada comando documentado existe en `package.json` y se ejecuta, y cada regla de la tabla tiene su test en `tests/lint/`, `scripts/` o `src/`, o está marcada como revisión humana.
- [x] 2.13 Verificación del front: `pnpm lint`, `pnpm typecheck`, `pnpm test` (con cobertura ≥ 80 %), `pnpm build` (con presupuesto) y `pnpm test:e2e`, todos en verde. Comprobar que solo cambió `front/`. — verificado: lint, typecheck, test (83), build y e2e (14) en verde; solo front/

## 3. repo — Validación local (sin dependencias; la verificación real depende de 2) — spec `web-architecture`

- [x] 3.1 Bloque del front en `.githooks/pre-commit` (D11). — test: .githooks/tests/pre-commit_test.sh (19 ok) + shellcheck
  - Ampliar `.githooks/tests/pre-commit_test.sh` con un `pnpm` falso en el `PATH`, controlado por variables, que registra sus invocaciones:
    - (a) un commit en `front/` con `lint` fallido → rechazado, y el mensaje nombra `pnpm lint`;
    - (b) un commit en `front/` con `typecheck` fallido → rechazado;
    - (c) un commit en `front/` sin `pnpm` en el `PATH` → rechazado con un mensaje sobre `pnpm`;
    - (d) un commit en `front/` con todo correcto → aceptado, y `pnpm` se invoca con `lint` y `typecheck`;
    - (e) un commit solo en `docs/` → aceptado sin invocar `pnpm` ni `uv`;
    - (f) un commit en `back/` y `front/` → se ejecutan ambos bloques;
    - (g) los casos existentes siguen pasando, incluido «commit solo en `front/` → `uv` no invocado».
  - Ciclo: RED con `sh .githooks/tests/pre-commit_test.sh` → reestructurar el hook en bloques → GREEN, y `shellcheck .githooks/pre-commit .githooks/tests/pre-commit_test.sh` limpio.
- [x] 3.2 Hook `PostToolUse` de Claude Code (D11). — test: .claude/hooks/tests/front-lint_test.sh (8 ok) + shellcheck
  - Test `.claude/hooks/tests/front-lint_test.sh` con un `pnpm` falso y JSON de entrada simulado:
    - (a) `front/src/x.tsx` con ESLint fallido → código 2, con la salida de ESLint en stderr;
    - (b) `front/src/x.ts` correcto → código 0, sin salida;
    - (c) `back/main.py` → código 0, y `pnpm` no se invoca;
    - (d) `front/src/api/schema.gen.ts` → no se invoca;
    - (e) `front/README.md` → no se invoca;
    - (f) sin `front/node_modules` → código 0, con un aviso que menciona `pnpm install`.
  - Ciclo: RED → implementar `.claude/hooks/front-lint.sh` y declarar el hook en `.claude/settings.json` (`matcher: "Edit|Write|MultiEdit"`) → GREEN, y `shellcheck` limpio.
- [x] 3.3 Actualizar la sección «Git: GitFlow obligatorio» del `AGENTS.md` raíz: el `pre-commit` también ejecuta `pnpm lint` y `pnpm typecheck` del front cuando el commit toca `front/` (requiere `pnpm` y dependencias instaladas), y el hook de Claude pasa ESLint en cada edición de `front/`. Verificación: el texto coincide con el comportamiento de los hooks y con `front/AGENTS.md`. — verificado: AGENTS.md coherente con ambos hooks

## 4. Verificación integral (orquestador; depende de 1, 2 y 3)

- [x] 4.1 Hook real: con `git config core.hooksPath .githooks`, preparar en la rama un `<p>Hola</p>` literal en `front/src/features/home/HomePage.tsx` y ejecutar `git commit`. Debe rechazarse con el error de `i18next/no-literal-string`. Deshacer sin commitear. Verificación: salida en el informe y `git status` limpio. — verificado: pre-commit real rechaza (exit 1) con i18next/no-literal-string; árbol limpio
- [x] 4.2 Hook de Claude real: pasar a `.claude/hooks/front-lint.sh` un JSON `PostToolUse` que apunte a un fichero de `features/` que importa de otra `feature`. Debe salir con código 2 y el error `boundaries/dependencies`. Deshacer. — verificado: hook real exit 2 con boundaries/dependencies; ficheros de prueba eliminados
- [x] 4.3 Contrato desactualizado: modificar en local `docs/contracts/openapi.yaml` (añadir un campo a `PingResponse`) y ejecutar `pnpm lint` en `front/`. Debe fallar con un mensaje que contiene `pnpm generate:api`. Restaurar el contrato sin commitear. — verificado: pnpm lint falla con «Ejecuta `pnpm generate:api`»; contrato restaurado
- [x] 4.4 `openspec validate front-harness --strict` en verde, y tests de `front` (lint, typecheck, test, build, e2e), `.githooks` y `.claude/hooks` en verde. Ningún fichero cambiado fuera de `docs/`, `front/`, `.githooks/`, `.claude/` y `AGENTS.md`. — verificado: validate --strict, front (lint/typecheck/test/build/e2e), .githooks (19 ok) y .claude/hooks (8 ok) en verde; alcance correcto

## Workflow follow-up

- Tras el merge de la PR en `develop` por el humano: `openspec archive front-harness`, que crea `openspec/specs/web-architecture/`.
- La issue #28 (autenticación del front) se construye sobre esta base: `auth/`, el middleware del token en `api/client.ts` y las guardas de ruta.
