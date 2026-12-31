# Proposal

Issue: [#34 — Base Componentes UI](https://github.com/iduetxe/Turnix/issues/34)

## Why

El front solo tiene la portada y la página «no encontrada», con clases de Tailwind sueltas (`slate-900`, `blue-800`…) que no siguen ninguna identidad visual. Antes de construir las primeras pantallas con formularios (autenticación #28, configuración del servicio, peticiones), hace falta una base común: los colores oficiales de Turnix, los controles de formulario y los botones, y un layout con cabecera. Así todas las funcionalidades nacen con el mismo aspecto, accesibles y sin reinventar cada control.

La identidad visual sale de la guía de diseño «Turnix — Gestor de Cuadrantes y Guardias (UI v1.5)» (`https://sites.google.com/kuorum.org/turnix-layout-guide/full-page-embed`), en concreto de su pestaña «Catálogo UI & Pantone» y de los controles de su prototipo.

Cubre la base de interfaz de PRD §6 (aplicación web responsive, accesible y en español) y la capa *Frontend web* de `docs/architecture.md`.

## What Changes

- **Tokens de diseño (`front/`)**: la paleta Pantone oficial de la guía (Azul Turnix, Verde Menta, Lavanda Suave, Coral Claro, Crema Cálido, Gris Neutro y Azul Abisal), con sus tonos de borde y de texto, más radios y anillo de foco, declarados como tema de Tailwind. Toda combinación de texto y fondo cumple el contraste WCAG 2.1 AA y un test lo comprueba.
- **Componentes base reutilizables (`front/src/components/`)**:
  - Controles de formulario: campo de texto (`Input`), `Select` (nativo, estilizado) y `Textarea`, con estados normal, foco, error y deshabilitado.
  - `Field`: etiqueta, ayuda, marca de obligatorio y mensaje de error enlazados al control de forma accesible (`label`, `aria-describedby`, `aria-invalid`).
  - `Button`: variantes `primary` (Azul Abisal), `secondary` (Azul Turnix), `outline` (blanco) y `danger` (terracota), tamaños `sm` y `md`, estado deshabilitado.
- **Layout básico (`front/src/app/`)**: cabecera estrecha y fija con el **logo de Turnix centrado** (enlaza a la portada) y el contenido de cada ruta debajo, en un único `<main>`.
- **Favicon (`front/`)**: el favicon de Turnix enlazado desde `index.html`.
- **Catálogo de componentes (`front/src/features/ui-catalog/`)**: ruta `/catalogo-ui` que muestra la paleta y todos los componentes en todos sus estados, para revisarlos y pasar axe en e2e. **Solo existe fuera de producción** (`VITE_APP_ENV` distinto de `prod`); en producción esa ruta muestra «Página no encontrada».
- **Harness (`front/AGENTS.md`)**: documenta los tokens y los componentes base, y que las pantallas nuevas los usan en lugar de estilos sueltos.

### Decisiones tomadas con el humano

- **Logo y favicon**: los aporta el humano (`TurnixLogo.svg`, vertical con símbolo, palabra y lema). En la cabecera se muestra en horizontal **símbolo + palabra «Turnix»**, sin lema ni fondo, recortando el SVG aportado. El favicon es el **símbolo recortado** del mismo SVG. No se dibuja ningún logo nuevo.
- **Select**: `<select>` nativo estilizado, sin Radix (sin descripción por opción).
- **Tipografía**: pila de sistema (fuente *sans* de Tailwind), sin dependencias de fuentes.
- **Catálogo**: ruta `/catalogo-ui` solo en entornos distintos de producción.

### Supuestos (menores, anotados)

- El logo de la cabecera enlaza a la portada y su nombre accesible es «Turnix».
- La cabecera mide 56 px de alto y es fija (*sticky*) en móvil y en escritorio.
- Se añade una variante `danger` de botón (no existe en la guía) para las acciones irreversibles que pide `front/AGENTS.md`; usa el terracota de la guía (`#7A351E`).
- Donde la guía no cumple WCAG 2.1 AA, manda la accesibilidad: el borde de los controles y el anillo de foco son más oscuros que en el prototipo (ver `design.md`).

## Capabilities

### New Capabilities

- `web-ui-components`: tokens de diseño y componentes base de interfaz (controles de formulario, campo con etiqueta/ayuda/error, botones) y su catálogo navegable fuera de producción.

### Modified Capabilities

- `web-app-shell`: se añade el layout con cabecera y logo centrado, y el favicon.

## Impact

- **Carpetas**: solo `front/`. No toca `docs/`, `back/`, `solver/` ni `arch/`.
- **Contratos**: no modifica ningún contrato de `docs/contracts/`.
- **Dependencias**: ninguna nueva.
- **Código afectado**: `front/src/index.css` (tema), `front/index.html` (favicon), `front/public/` (favicon), `front/src/components/` (nuevo), `front/src/app/` (layout, rutas), `front/src/features/home/HomePage.tsx` y `front/src/app/NotFoundPage.tsx` (dejan de declarar su propio `<main>` y usan los tokens), `front/src/features/ui-catalog/` (nuevo), `front/src/lib/config.ts`, `front/src/i18n/es.json`, `front/tests/e2e/`, `front/AGENTS.md`.
- **Glosario**: sin términos de dominio nuevos.

### Fuera de alcance

- Componentes compuestos o con Radix (diálogos, desplegables propios, *toasts*, pestañas), tarjetas de turno, insignias de perfil y la cuadrícula del cuadrante que aparecen en la guía.
- Navegación principal, menú de usuario o selector de periodo en la cabecera.
- Integración con `react-hook-form` + `zod` (los controles quedan preparados con `ref`, pero esa librería se instala con el primer formulario real).
- Modo oscuro e iconografía.
