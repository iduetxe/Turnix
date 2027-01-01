# Tasks

Orden de ejecución:
- No se modifica ningún contrato de `docs/contracts/`, así que no hay tarea de contrato previa. Todo el cambio es de **`front/`** (un único agente de carpeta).
- **1.1 → 1.2** (contraste y tokens) van primero: el resto de tareas usan los tokens.
- **1.3–1.6** (componentes) dependen de 1.2 y son independientes entre sí.
- **1.7** (layout) depende de 1.2. **1.8** (favicon) es independiente. Ambas usan el `TurnixLogo.svg` aportado por el humano (`/home/inaki.dominguez/Documents/TurnixLogo.svg`, solo lectura), recortado según design D6/D7.
- **1.9–1.10** (catálogo) dependen de 1.3–1.6. **1.11** (e2e) depende de 1.7–1.10. **1.12** (harness) al final.
- **2** es la verificación integral del orquestador.

Ciclo TDD en cada tarea: escribir el test → ejecutarlo y ver **RED** → implementar lo mínimo → ver **GREEN**.

Comandos de test (desde `front/`):
- Durante el ciclo: `pnpm exec vitest run <ruta>`; e2e: `pnpm exec playwright test <ruta>`.
- Al cerrar cada tarea: `pnpm lint && pnpm typecheck && pnpm test`.

## 1. front — Tokens, componentes base, layout y favicon — specs `web-ui-components`, `web-app-shell`

- [x] 1.1 Contraste WCAG como función pura (design D3). — test: front/src/lib/colorContrast.test.ts
  - Test unitario `src/lib/colorContrast.test.ts`: (a) `contrastRatio('#000000', '#FFFFFF')` = 21; (b) `contrastRatio('#1E2D4A', '#E3EDF7')` ≈ 11,59 (2 decimales); (c) es simétrica; (d) acepta mayúsculas/minúsculas y lanza error con un hex inválido (`'#12'`).
  - RED → implementar `src/lib/colorContrast.ts` → GREEN.
- [x] 1.2 Tokens de Turnix en el tema (design D1, D2). Depende de 1.1. — test: front/src/app/theme.test.ts
  - Test unitario `src/app/theme.test.ts`: importa `../index.css?raw`, extrae los `--color-*` de `@theme` y comprueba (a) que existen los siete colores de la guía con su valor exacto (`#E3EDF7`, `#D5EDE2`, `#E5E0F2`, `#FFE8DC`, `#FFF8E7`, `#F4F6F9`, `#1E2D4A`); (b) la tabla de pares de design D2 con su mínimo (4,5 texto; 3 bordes y foco), con mensaje que nombra el par si falla. Comprobar RED cambiando temporalmente `control-border` a `#94A3B8` (2,56:1) y verlo fallar con el nombre del par.
  - Implementar `@theme` con la tabla de D1 y `@layer base` (`body` con `bg-neutral-gray text-abyss`) en `src/index.css` → GREEN.
- [x] 1.3 `Button` (design D5). Depende de 1.2. — test: front/src/components/Button.test.tsx
  - Test unitario `src/components/Button.test.tsx`: (a) se encuentra por rol y nombre y ejecuta `onClick` con clic, Enter y Espacio (`userEvent`); (b) sin `type` dentro de un `<form>` no dispara `onSubmit`; (c) con `type="submit"` sí; (d) deshabilitado no ejecuta `onClick`; (e) cada `variant` y `size` aplica su clase distintiva (p. ej. `bg-abyss` en `primary`, `bg-danger` en `danger`) y por defecto es `primary`/`md`; (f) reenvía `ref` al `<button>`.
  - RED → implementar `src/components/Button.tsx` → GREEN.
- [x] 1.4 `Input` (design D4). Depende de 1.2. — test: front/src/components/Input.test.tsx
  - Test unitario `src/components/Input.test.tsx`: (a) reenvía `ref` y props nativas (`type`, `placeholder`, `value`/`onChange`); el usuario escribe y el valor cambia; (b) con `aria-invalid="true"` tiene la clase de borde de error; (c) deshabilitado no recibe foco con Tab ni texto.
  - RED → implementar `src/components/Input.tsx` → GREEN.
- [x] 1.5 `Select` nativo (design D4). Depende de 1.2. — test: front/src/components/Select.test.tsx
  - Test unitario `src/components/Select.test.tsx`: (a) con opciones «Actividad normal» / «Baja actividad», `userEvent.selectOptions` cambia el valor; (b) reenvía `ref`; (c) `aria-invalid` aplica borde de error; (d) deshabilitado no cambia de valor.
  - RED → implementar `src/components/Select.tsx` → GREEN.
- [x] 1.6 `Textarea` y `Field` (design D4, D9). Depende de 1.2. — test: front/src/components/Textarea.test.tsx + front/src/components/Field.test.tsx
  - Test unitario `src/components/Textarea.test.tsx`: escribe texto, reenvía `ref`, `aria-invalid` aplica borde de error, deshabilitado no edita.
  - Test unitario `src/components/Field.test.tsx`: (a) `getByLabelText('Nombre del servicio')` encuentra el control y clicar la etiqueta le da el foco; (b) con `hint`, `toHaveAccessibleDescription` incluye la ayuda; (c) con `error`, el control tiene `aria-invalid="true"`, la descripción accesible incluye el error y el texto es visible; (d) con `required`, la etiqueta incluye «(obligatorio)» y el control tiene `required`; (e) sin `hint` ni `error` no hay `aria-describedby`; (f) funciona con `Input`, `Select` y `Textarea`.
  - Añadir `form.required` a `es.json`. RED → implementar `src/components/Textarea.tsx` y `src/components/Field.tsx` → GREEN.
- [x] 1.7 Layout con cabecera y logo centrado (design D6, D9). Depende de 1.2. — test: front/src/app/AppHeader.test.tsx + front/src/app/App.test.tsx
  - Derivar `src/app/assets/logo-symbol.svg` y `src/app/assets/logo-wordmark.svg` del `TurnixLogo.svg` aportado (recorte por `viewBox`, sin trazo de fondo del lienzo ni trazos fuera del recorte). Verificación visual: renderizarlos a PNG (p. ej. `inkscape --export-type=png`, fuera del repo) y comprobar que el símbolo y la palabra salen completos y sin el lema.
  - Test unitario `src/app/AppHeader.test.tsx`: hay un `banner` con un enlace de nombre exactamente «Turnix» (el símbolo es decorativo) que contiene las dos imágenes del logo y apunta a `/`; desde `/cualquier/ruta` (`renderWithProviders(<AppRoutes />)`), pulsar el logo muestra la portada.
  - Ampliar `src/app/App.test.tsx`: en la portada y en «Página no encontrada» hay exactamente un `main` y un `banner`, y el contenido de la ruta está dentro del `main`.
  - Añadir `layout.logoAlt` a `es.json`. RED → implementar `src/app/AppHeader.tsx`, montar cabecera + `<main>` en `App.tsx`, cambiar el `<main>` de `HomePage` y `NotFoundPage` por un contenedor sin rol de *landmark* y sustituir sus colores sueltos por tokens → GREEN, con los tests existentes de `HomePage`, `NotFoundPage` y `App` también en verde.
- [x] 1.8 Favicon (design D7): símbolo recortado del `TurnixLogo.svg` con `viewBox` cuadrado. — test: front/src/app/favicon.test.ts
  - Test unitario `src/app/favicon.test.ts`: importa `../../index.html?raw` y comprueba que contiene `<link rel="icon" type="image/svg+xml" href="/favicon.svg"`; y que `public/favicon.svg` existe y empieza por `<svg` o `<?xml`.
  - RED → crear `public/favicon.svg` (recorte del símbolo) y añadir el `<link>` a `index.html` → GREEN.
- [x] 1.9 Catálogo solo fuera de producción: configuración y ruta (design D8). Depende de 1.3–1.6. — test: front/src/lib/config.test.ts + front/src/app/AppRoutes.test.tsx
  - Test unitario en `src/lib/config.test.ts`: `isUiCatalogEnabled()` es `false` con `VITE_APP_ENV=prod` y `true` con `dev`, `e2e` y sin definir (`vi.stubEnv`).
  - Test unitario `src/app/AppRoutes.test.tsx`: con `VITE_APP_ENV=dev`, `/catalogo-ui` muestra el encabezado del catálogo; con `prod`, muestra «Página no encontrada».
  - RED → implementar `isUiCatalogEnabled` y la ruta condicional en `AppRoutes.tsx` → GREEN.
- [x] 1.10 Página del catálogo (design D8, D9). Depende de 1.9. — test: front/src/features/ui-catalog/UiCatalogPage.test.tsx
  - Test unitario `src/features/ui-catalog/UiCatalogPage.test.tsx`: (a) un `h1` del catálogo; (b) la paleta lista los siete colores de la guía con nombre y hex; (c) hay campos de texto, selector y área de texto en estados normal, con ayuda, con error (`aria-invalid`), obligatorio y deshabilitado, encontrables por etiqueta; (d) hay botones de las cuatro variantes y los dos tamaños, y uno deshabilitado.
  - Textos en `es.json` bajo `uiCatalog.*`. RED → implementar `src/features/ui-catalog/UiCatalogPage.tsx` (y subcomponentes en la misma carpeta si hace falta, uno por fichero) → GREEN.
- [x] 1.11 E2E del layout, favicon y catálogo con axe. Depende de 1.7–1.10. — test: front/tests/e2e/home.spec.ts + front/tests/e2e/ui-catalog.spec.ts
  - Ampliar `tests/e2e/home.spec.ts` a 375 y 1280 px: (a) `banner` con el enlace «Turnix» centrado (su centro horizontal a ±2 px del centro del viewport); (b) tras desplazar en una página más alta que la ventana (`/catalogo-ui`), la cabecera sigue con `top` = 0; (c) exactamente un `main`; (d) `link[rel=icon]` apunta a `/favicon.svg` y `GET /favicon.svg` responde 200 con `image/svg+xml`.
  - Nuevo `tests/e2e/ui-catalog.spec.ts` a 375 y 1280 px: la página carga y axe no reporta violaciones; el foco con Tab sobre un botón es visible (tiene `outline` o `box-shadow` distinto de `none`).
  - Verificación: `pnpm test:e2e` en verde (la portada y «no encontrada» siguen sin violaciones de axe).
- [x] 1.12 Harness: documentar en `front/AGENTS.md` (sección «UX y diseño») los tokens de Turnix (enlazando a la guía y a este design), los componentes base de `src/components/` y la regla de usarlos en lugar de colores y controles sueltos, y la ruta `/catalogo-ui`. Actualizar en la tabla del stack que Radix sigue pendiente. Verificación: `pnpm lint` (Prettier) en verde y los enlaces relativos resuelven. — verificado: pnpm lint en verde

## 2. Verificación integral (orquestador)

- [x] 2.1 Desde `front/`: `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e` en verde (cobertura ≥ 80 %, JS inicial ≤ 250 kB gzip); `git diff --stat` solo muestra ficheros de `front/` y de este cambio; `openspec validate ui-base-components --strict` en verde. — verificado: lint, typecheck, test (163), build (88,8 kB), test:e2e (26/26) y validate --strict en verde (PR #38)
- [x] 2.2 Revisión visual con el humano de `/catalogo-ui` y la portada a 375 y 1280 px (`pnpm dev`), comparando con la guía. — revisado y aprobado por el humano; PR #38 mergeada

## Workflow follow-up

- PR contra `develop` con `Closes #34` y tarea a **Review** (skill `commit-pr`).
- Tras el merge del humano: `openspec archive ui-base-components`.
