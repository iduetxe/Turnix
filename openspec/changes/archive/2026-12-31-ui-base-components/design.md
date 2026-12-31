# Design

## Context

- El front (React 18 + TypeScript + Vite + **Tailwind CSS v4** vía `@tailwindcss/vite`) tiene hoy `src/index.css` con solo `@import 'tailwindcss'`. No existe `src/components/` ni `public/`, ni favicon.
- `App` (`src/app/App.tsx`) es el layout raíz: fija `document.title` y pinta `<Outlet />`. `HomePage` y `NotFoundPage` declaran cada una su propio `<main className="min-h-screen …">` con colores sueltos (`slate-*`, `blue-*`).
- Reglas de `front/AGENTS.md` que condicionan el diseño: un componente por fichero, exportaciones con nombre, sin textos literales (i18n), `components/` solo importa de `components/`, `i18n/` y `lib/`; cobertura ≥ 80 %; JS inicial ≤ 250 kB gzip; axe sin violaciones a 375 y 1280 px.
- La guía de diseño es un prototipo React embebido en Google Sites. De su pestaña «Catálogo UI & Pantone» y de sus controles se han extraído los valores de este documento (ver tabla de tokens).

## Goals / Non-Goals

**Goals:**
- Un único sitio (el tema de Tailwind) con los colores, radios y foco de Turnix.
- Controles nativos estilizados que cualquier formulario futuro pueda usar tal cual, también con `react-hook-form` (reenvían `ref` y props nativas).
- Accesibilidad AA comprobada por tests, no solo por revisión.

**Non-Goals:**
- Librería de componentes compleja (Radix, diálogos, desplegables propios), iconos, modo oscuro, Storybook.
- Rediseñar la portada: solo pasa a usar los tokens y el layout.

## Decisions

### D1. Tokens en `@theme` de Tailwind v4 (`src/index.css`)

Los colores se declaran como variables `--color-*` dentro de `@theme`, de modo que Tailwind genera las utilidades (`bg-turnix-blue`, `text-abyss`, `border-control`…). Nombres en inglés, comentario con el nombre y el Pantone de la guía:

| Token | Valor | Guía | Uso |
|---|---|---|---|
| `abyss` | `#1E2D4A` | Azul Abisal · PANTONE 534 C | Texto, botón `primary`, anillo de foco |
| `turnix-blue` | `#E3EDF7` | Azul Turnix · PANTONE 656 C | Botón `secondary`, opción seleccionada |
| `turnix-blue-hover` | `#D3E4F4` | prototipo | *Hover* de `secondary` |
| `turnix-blue-border` | `#BDD4EB` | prototipo | Borde de `secondary` |
| `neutral-gray` | `#F4F6F9` | Gris Neutro · Cool Gray 1 C | Fondo de página, *hover* de `outline`, control deshabilitado |
| `mint` / `mint-border` / `mint-ink` | `#D5EDE2` / `#A9DBC5` / `#1B4D3E` | Verde Menta · PANTONE 565 C | Estados «activo» (uso futuro) |
| `lavender` / `lavender-border` / `lavender-ink` | `#E5E0F2` / `#C9BEE6` / `#3B2E5A` | Lavanda Suave · PANTONE 5305 C | Planta / consultas (uso futuro) |
| `coral` / `coral-border` / `coral-ink` | `#FFE8DC` / `#F5C6AE` / `#7A351E` | Coral Claro · PANTONE 719 C | Guardias (uso futuro) |
| `cream` / `cream-border` | `#FFF8E7` / `#F0D999` | Crema Cálido · PANTONE 7499 C | Alertas (uso futuro) |
| `danger` | `#7A351E` | terracota del prototipo | Texto de error, botón `danger` |
| `danger-border` | `#C9643B` | prototipo | Borde de control con error |
| `control-border` | `#64748B` | Tailwind `slate-500` | Borde de los controles |
| `muted-ink` | `#475569` | Tailwind `slate-600` | Texto de ayuda |

Radios: `rounded-xl` (0,75 rem) para controles y botones, como en el prototipo. Tipografía: la pila *sans* por defecto de Tailwind. En `@layer base`, `body` usa `bg-neutral-gray text-abyss`.

**Alternativa descartada**: variables HSL estilo shadcn (`--primary`, `--secondary`…) del *boilerplate* de la guía. Son genéricas del generador del prototipo, no la paleta Turnix; el propio prototipo no las usa y pinta con los hex de arriba.

### D2. Accesibilidad por encima de la guía donde no cumple

- **Borde de controles**: el prototipo usa `slate-200` (≈ 1,2:1 sobre blanco), que incumple WCAG 1.4.11. Se usa `control-border` `#64748B` (4,76:1).
- **Foco**: el prototipo usa `ring-[#1E2D4A]/15` (casi invisible). Se usa anillo sólido de 2 px `abyss` con separación de 2 px (`focus-visible:`), 13,7:1.
- **Error**: borde `danger-border` (3,91:1) y mensaje en texto `danger` (8,92:1), con `aria-invalid` y el mensaje en `aria-describedby`; nunca solo color.

Contrastes calculados (WCAG): `abyss` sobre blanco 13,73; sobre `turnix-blue` 11,59; sobre `turnix-blue-hover` 10,57; sobre `neutral-gray` 12,68; sobre `cream` 12,97; blanco sobre `danger` 8,92; `coral-ink` sobre `coral` 7,57; `mint-ink` sobre `mint` 7,83; `lavender-ink` sobre `lavender` 9,44; `muted-ink` sobre blanco 7,58.

### D3. Test de contraste sobre los tokens reales

- `src/lib/colorContrast.ts`: función pura `contrastRatio(hexA, hexB)` según la fórmula de luminancia relativa de WCAG 2.1.
- `src/app/theme.test.ts`: importa `../index.css?raw`, extrae los `--color-*` declarados en `@theme` y comprueba (a) que existen los siete colores de la guía con su valor y (b) una tabla de pares `[texto, fondo, mínimo]` (4,5 para texto, 3 para bordes y foco). Si un par no cumple, el mensaje del test nombra el par. Así un cambio de token que rompa el contraste falla en `pnpm test`.

### D4. Controles nativos + `Field` con *render prop*

- `Input`, `Select` y `Textarea` (`src/components/`) son envoltorios finos del elemento nativo: aceptan todas sus props, reenvían `ref` (`forwardRef`) y añaden las clases del tema. El estado de error lo marca `aria-invalid="true"` (las clases usan la variante `aria-invalid:`), de modo que no hay prop booleana separada que pueda desincronizarse.
- `Field` recibe `label`, `hint?`, `error?`, `required?` y `children: (controlProps) => ReactNode`. Genera ids con `useId`, pinta `<label htmlFor>`, el texto «(obligatorio)» desde i18n, la ayuda y el error, y entrega al hijo `{ id, required, 'aria-invalid', 'aria-describedby' }`. El error se pinta como texto normal enlazado por `aria-describedby`, sin `role="alert"`, para no interrumpir al lector de pantalla en cada render; el aviso global de errores al enviar es responsabilidad de cada formulario.
- **Alternativa descartada**: `TextField`, `SelectField`, `TextareaField` con la etiqueta dentro. Triplica la lógica de etiqueta/ayuda/error; con *render prop* vive en un solo sitio.
- **Alternativa descartada**: Radix Select (decisión del humano): `<select>` nativo es accesible, funciona con el selector del sistema en móvil y no añade peso. Pierde las descripciones por opción del prototipo.

### D5. `Button`

Props nativas de `<button>` + `variant: 'primary' | 'secondary' | 'outline' | 'danger'` (por defecto `primary`) y `size: 'sm' | 'md'` (por defecto `md`); `type` por defecto `button`. Variantes según el prototipo: `primary` = fondo `abyss`, texto blanco; `secondary` = `turnix-blue` con borde `turnix-blue-border` («Generar cuadrante»); `outline` = blanco con borde `control-border` («Exportar»); `danger` = fondo `danger`, texto blanco. Deshabilitado: `disabled:opacity-60 disabled:cursor-not-allowed`. Las clases por variante se resuelven con un mapa tipado (`Record<ButtonVariant, string>`), sin dependencias tipo `clsx`/`cva`.

### D6. Layout en `App` + `AppHeader`

- `src/app/AppHeader.tsx`: `<header>` `sticky top-0 h-14 bg-white/90 backdrop-blur border-b`, con el logo centrado (`flex justify-center items-center`), envuelto en `<Link to="/">` cuyo nombre accesible es «Turnix» (`alt` desde i18n). El logo es horizontal: **símbolo + palabra «Turnix»** uno junto a otro, a unos 32 px de alto, sin el lema y sin fondo.
- Origen del logo: el humano aporta `TurnixLogo.svg` (vertical, 954×971: símbolo arriba, palabra «Turnix» y el lema «Gestión inteligente de guardias» debajo, con un trazo de fondo opaco `#F4F8FC` del tamaño del lienzo). De él se derivan dos SVG recortados con `viewBox`: `src/app/assets/logo-symbol.svg` (solo el símbolo) y `src/app/assets/logo-wordmark.svg` (solo la palabra). En cada recorte se elimina el trazo de fondo del lienzo y los trazos que quedan completamente fuera del área recortada, para no cargar trazos invisibles. Se importan con Vite (llevan hash y caché larga). El símbolo es decorativo (`alt=""`) y la palabra lleva el `alt` «Turnix», de modo que el enlace se anuncia una sola vez.
- `App` pinta `<AppHeader />` y `<main className="…"><Outlet /></main>`. `HomePage` y `NotFoundPage` cambian su `<main>` por un `<div>`/`<section>` y sustituyen `slate-*`/`blue-*` por tokens. Su comportamiento y textos no cambian.
- El logo vive en `app/` (no en `components/`) porque es parte de la estructura de la aplicación, no un componente reutilizable.

### D7. Favicon

`front/public/favicon.svg`, servido tal cual por Vite y Firebase Hosting, y `<link rel="icon" type="image/svg+xml" href="/favicon.svg" />` en `index.html`. Decisión del humano: el favicon es **el símbolo recortado del `TurnixLogo.svg`** (mismo recorte que `logo-symbol.svg`, con `viewBox` cuadrado), no el `TurnixFavicon.png` aportado (PNG de 537 px y 226 kB). No se dibuja ni se redibuja nada: solo se recorta el SVG aportado.

### D8. Catálogo solo fuera de producción

- `src/lib/config.ts` añade `isUiCatalogEnabled(): boolean` → `getAppEnv() !== 'prod'`.
- `AppRoutes` registra `<Route path="catalogo-ui" element={<UiCatalogPage />} />` solo si `isUiCatalogEnabled()`; si no, la ruta cae en `*` → `NotFoundPage`.
- `src/features/ui-catalog/UiCatalogPage.tsx` (más subcomponentes en la misma carpeta si crece: `ColorPalette`, etc.) muestra la paleta y cada componente en todos sus estados. Sus textos van a `es.json` bajo `uiCatalog.*`.
- El código del catálogo sigue en el bundle de producción (el condicional es en tiempo de ejecución). Es pequeño; si algún día pesa, se pasa a `lazy()`. El presupuesto de 250 kB lo vigila `pnpm build`.

### D9. i18n

Claves nuevas: `layout.logoAlt` («Turnix»), `form.required` («obligatorio»; la etiqueta lo pinta entre paréntesis), y `uiCatalog.*` con los textos de ejemplo del catálogo.

### D10. Dependencias

Ninguna nueva. Tailwind v4, Testing Library, `user-event`, Playwright y axe ya están instalados.

## Risks / Trade-offs

- [Desviación visual respecto a la guía (bordes y foco más oscuros)] → Es exigencia de WCAG 2.1 AA del PRD; queda documentado en D2 y el humano lo revisa en `/catalogo-ui`.
- [Sin logo ni favicon la tarea no se puede cerrar] → Tarea marcada como bloqueada; el resto de tareas no dependen de ella salvo el layout (que puede avanzar con el test y conectar el SVG al final).
- [El catálogo se incluye en el bundle de producción] → Coste bajo y controlado por el presupuesto de bundle; alternativa `lazy()` disponible.
- [`?raw` del CSS en el test acopla el test al formato del fichero] → El test solo parsea líneas `--color-<nombre>: #hex;` dentro de `@theme`; si se cambia el formato, el test falla de forma explícita.

## Migration Plan

Sin migración: no hay datos ni contratos. Rollback = revertir la PR.
