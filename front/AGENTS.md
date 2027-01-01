# AGENTS.md — front/

Lee primero el [`AGENTS.md` de la raíz](../AGENTS.md). Este fichero define cómo se programa la aplicación web, qué reglas no se pueden saltar y **cómo se valida cada una**. Solo modificas ficheros dentro de `front/`. La decisión de arquitectura completa está en el [ADR 0004](../docs/adr/0004-arquitectura-front.md).

## Propósito

Aplicación web responsive de Turnix, servida como SPA estática desde **Firebase Hosting**.

- **Escritorio** (Administrador): configuración del servicio, periodos, ejecución del generador, editor manual de cuadrantes, matriz de equidad, publicación y exportaciones.
- **Móvil** (Trabajador): consulta de turnos, balance anual por día, actividades fijas, elección de bloque de festivos, envío de peticiones y exportación .ics.

## Stack

Todo el código es `.ts` / `.tsx`; no se admite JavaScript. Gestor de paquetes: **pnpm** (versión fijada en `packageManager`), con **Node 22**.

| Pieza                                                        | Estado                                                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| React 18 + TypeScript (`strict`) + Vite                      | Instalado                                                                      |
| React Router v7 (modo librería: `BrowserRouter` + `Routes`)  | Instalado                                                                      |
| TanStack Query (estado del servidor)                         | Instalado                                                                      |
| Cliente de API generado (`openapi-typescript` + `openapi-fetch`) | Instalado (`src/api/schema.gen.ts`, versionado)                            |
| react-i18next (español por defecto, claves tipadas)          | Instalado                                                                      |
| Tailwind CSS                                                 | Instalado                                                                      |
| ESLint + Prettier                                            | Instalado (con `eslint-plugin-boundaries`, `eslint-plugin-i18next`, `eslint-comments`) |
| Vitest + Testing Library + MSW + cobertura v8                | Instalado                                                                      |
| Playwright + `@axe-core/playwright`                          | Instalado                                                                      |
| Firebase Auth (SDK web modular: solo `firebase/app` y `firebase/auth`) | Instalado (`src/auth/firebaseAuthGateway.ts`, único fichero que lo importa)    |
| Radix UI (primitivas accesibles)                             | Instalado, un paquete por primitiva: `@radix-ui/react-dropdown-menu` (menú del bloque de usuario), `@radix-ui/react-dialog` (panel móvil del menú) y `@radix-ui/react-tooltip` (nombres del menú plegado). Los componentes base siguen usando controles nativos; otra primitiva se instala con la funcionalidad que la necesite |
| `lucide-react` (iconos)                                      | Instalado: importaciones con nombre y `aria-hidden="true"`; el nombre accesible lo da el texto del control |
| react-hook-form + zod (formularios)                          | Se instala con la primera funcionalidad que lo use                             |
| date-fns (fechas, zona `Europe/Madrid`)                      | Se instala con la primera funcionalidad que lo use                             |

Una dependencia nueva se justifica en el `design.md` del cambio (vigilar el bundle: ver presupuesto). Si una dependencia trae scripts de instalación, se aprueban o deniegan explícitamente en `allowBuilds` de `pnpm-workspace.yaml` (hoy se deniegan los de `@firebase/util` y `protobufjs`, que no hacen falta en el navegador); si no, `pnpm install --frozen-lockfile` falla con `ERR_PNPM_IGNORED_BUILDS`.

## Estructura

```
front/
├── package.json · pnpm-workspace.yaml · vite.config.ts · eslint.config.ts · eslint-import-resolver.ts · playwright.config.ts
├── firebase.json             ← Hosting (rewrites SPA, cabeceras)
├── public/                   ← estáticos servidos tal cual (favicon.svg)
├── scripts/                  ← deploy.sh, check-api.ts, check-bundle-size.ts (+ sus tests)
├── src/
│   ├── main.tsx              ← arranque: <AppProviders><AppRouter/></AppProviders>
│   ├── app/                  ← router (AppRouter, AppRoutes), guarda de rutas (RequireSession), providers (AppProviders + ConfigMissingPage), ruta raíz (App), inicio (HomeRoute), ámbito de servicio (ServiceScope + useCurrentService), modelo de navegación (navigation.ts), layouts (AppShell con Sidebar, PrimaryNav, TopBar, NavigationTabs, UserMenu y MobileMenu; PlainLayout), Logo, MeErrorNotice, useSidebarCollapsed, assets/ (logo), NotFoundPage, createQueryClient
│   ├── api/                  ← schema.gen.ts (generado), client.ts (con configureApiAuth) y un hook de TanStack Query por operación (ping.ts, me.ts); services.ts es PROVISIONAL (lista de servicios del usuario sin petición, hasta que exista el endpoint)
│   ├── auth/                 ← sesión: AuthGateway (interfaz y errores), firebaseAuthGateway (adaptador de Firebase), AuthProvider y useSession
│   ├── features/<nombre>/    ← una carpeta por funcionalidad (hoy: auth/ con LoginPage, ForgotPasswordPage y AccessDeniedPage; services/ con ChooseServicePage; status/ con StatusPage y ApiStatus; ui-catalog/ con el catálogo)
│   ├── components/           ← UI reutilizable sin dominio ni datos (Button, Input, Select, Textarea, Field, InProgress)
│   ├── i18n/                 ← es.json, inicialización y tipos de las claves (i18next.d.ts)
│   ├── lib/                  ← utilidades puras (config, email, colorContrast, initials) y displayStorage (datos de visualización en el navegador)
│   └── test/                 ← renderWithProviders, FakeAuthGateway, servidor MSW y handlers, servicios ficticios (services.ts), LocationProbe y CurrentServiceFromUrl
└── tests/
    ├── e2e/                  ← Playwright (support/auth.ts: simulación de Firebase Auth y del back)
    └── lint/                 ← tests de las reglas de ESLint (ejecutan ESLint sobre fixtures)
```

Un fichero de código en `src/` fuera de estas capas hace fallar `pnpm lint`. Los únicos ficheros sueltos permitidos en `src/` son `main.tsx` y los `*.d.ts`.

### Matriz de capas

| Desde \ puede importar       | app | api | auth | features (misma) | features (otra) | components | i18n | lib | test |
| ---------------------------- | --- | --- | ---- | ---------------- | --------------- | ---------- | ---- | --- | ---- |
| `main.tsx`                   | ✔   | ✘   | ✘    | —                | ✘               | ✘          | ✔    | ✘   | ✘    |
| app                          | ✔   | ✔   | ✔    | ✔                | ✔               | ✔          | ✔    | ✔   | ✘    |
| features/X                   | ✘   | ✔   | ✔    | ✔                | ✘               | ✔          | ✔    | ✔   | ✘    |
| auth                         | ✘   | ✔   | ✔    | —                | ✘               | ✘          | ✔    | ✔   | ✘    |
| components                   | ✘   | ✘   | ✘    | —                | ✘               | ✔          | ✔    | ✔   | ✘    |
| api                          | ✘   | ✔   | ✘    | —                | ✘               | ✘          | ✘    | ✔   | ✘    |
| i18n                         | ✘   | ✘   | ✘    | —                | ✘               | ✘          | ✔    | ✘   | ✘    |
| lib                          | ✘   | ✘   | ✘    | —                | ✘               | ✘          | ✘    | ✔   | ✘    |
| test/                        | ✔   | ✔   | ✔    | —                | ✘               | ✔          | ✔    | ✔   | ✔    |

- Los tests (`*.test.ts(x)`) pueden importar lo mismo que su capa y, además, `test/`. Ningún fichero de producción importa de `test/`.
- Entre capas se importa con el alias `@/` (`@/lib/config`); dentro de una misma capa, con rutas relativas.
- Los paquetes externos no son capas; los restringen las reglas de construcciones prohibidas.
- Lo compartido entre funcionalidades va a `components/` (UI) o `lib/` (lógica pura).

## Reglas no negociables y cómo se validan

Cada regla falla en un comando concreto. El `pre-commit` ejecuta `pnpm lint` y `pnpm typecheck` cuando el commit toca `front/`, y un hook `PostToolUse` de Claude Code (`.claude/hooks/front-lint.sh`) pasa ESLint sobre cada `.ts`/`.tsx` de `front/` que edita un agente y le devuelve los errores como bloqueo. La CI (`front-checks.yml`) ejecuta `lint`, `typecheck`, `test`, `build` y `test:e2e`.

| Regla                                                                                          | Cómo se valida                                                  | Test que prueba la validación                     |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------- |
| Código de `src/` solo dentro de las capas                                                      | lint (`boundaries/no-unknown-files`) · pre-commit · hook        | `tests/lint/boundaries.test.ts`                   |
| Importaciones según la matriz de capas (una `feature` no importa de otra, nada de producción importa de `test/`…) | lint (`boundaries/dependencies`) · pre-commit · hook | `tests/lint/boundaries.test.ts`                   |
| Sin textos visibles literales (texto JSX, `aria-label`, `title`, `placeholder`, `alt`)         | lint (`i18next/no-literal-string`) · pre-commit · hook          | `tests/lint/i18n.test.ts`                         |
| Claves de traducción existentes en `es.json`                                                   | typecheck (claves tipadas) · pre-commit                         | `src/i18n/keys.test.ts` (`@ts-expect-error`)      |
| `localStorage` / `sessionStorage` solo en `src/lib/displayStorage.ts` (y su test), para datos de visualización ([ADR 0005](../docs/adr/0005-datos-visualizacion-almacenamiento-navegador.md)); `window.localStorage` / `window.sessionStorage`, en ningún sitio | lint (`no-restricted-globals`, `no-restricted-properties`)      | `tests/lint/forbidden.test.ts`                    |
| Sin `console` (salvo en `scripts/`)                                                            | lint (`no-restricted-globals`)                                  | `tests/lint/forbidden.test.ts`                    |
| Sin `dangerouslySetInnerHTML`                                                                  | lint (`no-restricted-syntax`)                                   | `tests/lint/forbidden.test.ts`                    |
| Sin `export default` (salvo `vite.config.ts`, `eslint.config.ts`, `playwright.config.ts`)      | lint (`no-restricted-syntax`)                                   | `tests/lint/forbidden.test.ts`                    |
| `fetch` solo en `api/` (y `test/`)                                                             | lint (`no-restricted-globals`)                                  | `tests/lint/forbidden.test.ts`                    |
| Firebase solo en `auth/`; `openapi-fetch` solo en `api/`                                       | lint (`no-restricted-imports`)                                  | `tests/lint/forbidden.test.ts`                    |
| `new Date()` / `Date.now()` solo en `lib/`                                                     | lint (`no-restricted-syntax`)                                   | `tests/lint/forbidden.test.ts`                    |
| Sin `@ts-ignore`; `@ts-expect-error` solo con justificación                                    | lint (`@typescript-eslint/ban-ts-comment`)                      | `tests/lint/forbidden.test.ts`                    |
| Sin `any`                                                                                      | lint (`@typescript-eslint/no-explicit-any`)                     | `tests/lint/forbidden.test.ts`                    |
| `eslint-disable` siempre con `-- motivo`; nunca de reglas `boundaries/*` ni `i18next/*`; sin directivas sin uso | lint (`eslint-comments/*`, `reportUnusedDisableDirectives`) | `tests/lint/disable-directives.test.ts`           |
| Formato Prettier                                                                               | lint (`prettier --check`; se corrige con `pnpm format`)         | `tests/lint/format.test.ts`                       |
| Cliente de API generado al día con `docs/contracts/openapi.yaml` y sin editar a mano           | lint (`pnpm check:api`)                                         | `scripts/check-api.test.ts`, `tests/lint/format.test.ts` |
| Tipos estrictos (`strict`, `noUncheckedIndexedAccess`…)                                        | typecheck                                                       | —                                                 |
| Tests unitarios sin red real                                                                   | test (MSW con `onUnhandledFrame: 'error'`)                      | `src/test/msw/server.test.ts`                     |
| Cobertura ≥ 80 % (líneas, ramas, funciones, sentencias) de `src/`                              | test (`vitest run --coverage`)                                  | el propio umbral de `vite.config.ts`              |
| JS inicial ≤ 250 kB gzip                                                                       | build (`scripts/check-bundle-size.ts`)                          | `scripts/check-bundle-size.test.ts`               |
| Accesibilidad WCAG 2.1 AA de las vistas                                                        | test:e2e (axe a 375 y 1280 px)                                  | `tests/e2e/navigation.spec.ts`, `tests/e2e/status.spec.ts`, `tests/e2e/ui-catalog.spec.ts`, `tests/e2e/auth.spec.ts` |
| Contraste WCAG de los tokens de color (texto 4,5:1; bordes y foco 3:1)                         | test (`src/app/theme.test.ts`)                                  | el propio test                                    |
| Un componente por fichero; nombres del glosario; uniones discriminadas para estados; UX y textos claros | **revisión humana**                                    | —                                                 |
| El front no es autoridad (la validación definitiva es del back); guardas de ruta solo como UX  | **revisión humana**                                             | —                                                 |

Las reglas de ESLint tienen mensajes en español que nombran la alternativa. Si una regla te bloquea, cambia el código: **no** se desactivan reglas para hacer pasar algo, y las de arquitectura no se pueden desactivar.

## Convenciones

- Código e identificadores en inglés; **todo texto visible en español** desde `src/i18n/es.json` con `t()`.
- Nombres del glosario ([`docs/glossary.md`](../docs/glossary.md)) en tipos y componentes.
- Componentes funcionales y hooks; un componente por fichero; exportaciones con nombre.
- Props tipadas con `type` explícito; los tipos de la API se importan de `src/api/schema.gen.ts` (vía los hooks de `api/`), nunca se redefinen. Única excepción, provisional: `ServiceSummary` de `src/api/services.ts`, declarado a mano hasta que el contrato exponga los servicios del usuario.
- Uniones discriminadas para estados (p. ej. `status` de una query: `pending` / `success` / `error`) en lugar de booleanos sueltos.
- Fechas con zona `Europe/Madrid`, siempre desde utilidades de `lib/` (con `date-fns` cuando se instale).
- Configuración por variables `VITE_*`, leídas en `src/lib/config.ts`; solo valores públicos.

## Cliente de API

- `pnpm generate:api` regenera `src/api/schema.gen.ts` desde `../docs/contracts/openapi.yaml` (y lo formatea). El fichero se versiona y **no se edita a mano**.
- **Cuando cambie `docs/contracts/openapi.yaml`, hay que ejecutar `pnpm generate:api` en una tarea de `front`**: si no, `pnpm lint` (y la CI del front) falla con un mensaje que lo pide.
- `src/api/client.ts` crea el cliente de `openapi-fetch` con `VITE_API_BASE_URL`. Cada operación tiene su hook de TanStack Query en `src/api/<operación>.ts` (p. ej. `usePing`, `useMe`), que valida la forma de la respuesta.
- **Sesión en el cliente:** `api/` no puede importar `auth/`, así que la sesión se inyecta con `configureApiAuth({ getIdToken, onUnauthorized, onForbidden })` (devuelve la función que la retira). Un middleware añade `Authorization: Bearer <ID token>` si hay token y avisa de cada `401` (la sesión se cierra y se vuelve al inicio de sesión con el aviso de caducada) y `403` («Acceso no autorizado»). Lo registra `AuthProvider` al montarse: cualquier hook nuevo de `api/` lo hereda sin hacer nada.
- **Servicios del usuario (provisional):** `useMyServices({ enabled })` de `src/api/services.ts` devuelve `ServiceSummary[]` (`{ id, name }`, `queryKey: ['services']`) con los estados habituales. El contrato todavía no expone los servicios, así que su `queryFn` no hace ninguna petición: resuelve un único «Servicio de ejemplo» (UUID `00000000-0000-4000-8000-000000000001`). Cuando exista el endpoint solo cambian la `queryFn` y el tipo, que pasará a salir de `schema.gen.ts`.
- **Datos de un Servicio:** toda consulta de TanStack Query con datos de un Servicio lleva el `serviceId` en su clave (p. ej. `['services', serviceId, 'workers']`), para que cambiar de servicio nunca muestre datos del anterior. El `serviceId` sale de `useCurrentService()` (ver «Layout y navegación»).
- Si el contrato no encaja con lo que necesita el front, el problema está en el contrato: para y repórtalo (no se modifica `docs/contracts/` desde aquí).

## UX y diseño

- **Tokens de Turnix:** la paleta de la guía de diseño «Turnix — Gestor de Cuadrantes y Guardias» (pestaña «Catálogo UI & Pantone», `https://sites.google.com/kuorum.org/turnix-layout-guide/full-page-embed`) está declarada en `@theme` de [`src/index.css`](src/index.css), que es la fuente de verdad de los tokens (requisitos en [`web-ui-components`](../openspec/specs/web-ui-components/spec.md)). Tailwind genera sus utilidades: `abyss` (Azul Abisal, texto y botón principal), `turnix-blue` (+ `-hover`, `-border`), `neutral-gray` (fondo de página), `mint`, `lavender`, `coral`, `cream` (con `-border` / `-ink`), `danger` (+ `-border`), `control-border` y `muted-ink`. Se usan siempre estos tokens: **no** se pintan colores sueltos (`slate-*`, `blue-*`, hex arbitrarios). `src/app/theme.test.ts` comprueba los colores de la guía y el contraste WCAG de cada par texto/fondo (4,5:1) y borde/foco (3:1); un token nuevo que se use como texto o borde se añade a esa tabla.
- **Componentes base (`src/components/`):** `Button` (`variant`: `primary` · `secondary` · `outline` · `danger`; `size`: `sm` · `md`; `type="button"` por defecto), `Input`, `Select` (nativo) y `Textarea`, que aceptan las props nativas y reenvían `ref`, y `Field`, que pinta etiqueta, «(obligatorio)», ayuda y error y entrega al control `id`, `required`, `aria-invalid` y `aria-describedby` (`<Field label=…>{(control) => <Input {...control} />}</Field>`). Los formularios y botones de las funcionalidades usan estos componentes en lugar de controles sueltos; el error se marca con `aria-invalid`, nunca solo con color. `InProgress` es el marcador «En progreso» de una vista cuyo contenido todavía no existe (icono decorativo y dos textos, sin encabezado).
- **Layout:** dos layouts, `AppShell` dentro de un servicio y `PlainLayout` fuera, cada uno con un único `<main>`; las páginas no declaran su propio `<main>` ni `<header>`. Detalle en «Layout y navegación».
- **Iconos:** de `lucide-react`, siempre decorativos (`aria-hidden="true"`) junto a un texto visible o solo para lectores de pantalla.
- **Catálogo `/catalogo-ui`:** muestra la paleta y cada componente en todos sus estados; solo existe fuera de producción (`isUiCatalogEnabled()` en `src/lib/config.ts`). Al crear o cambiar un componente base, se añade al catálogo y se revisa allí a 375 y 1280 px (`tests/e2e/ui-catalog.spec.ts` pasa axe).
- **Mobile-first** para las vistas de Trabajador; el editor de cuadrantes está optimizado para escritorio pero no se rompe en móvil.
- Usuarios no técnicos: lenguaje claro, sin jerga técnica, confirmaciones antes de acciones irreversibles (publicar).
- Los diagnósticos del solver y las violaciones de reglas duras se muestran tal y como los explica el back, señalando el día y el puesto afectados.
- Accesibilidad **WCAG 2.1 AA**: navegación por teclado, contraste, etiquetas, no depender solo del color.
- Estados de carga, vacío y error en todas las vistas con datos.

## Layout y navegación

- **El Servicio va en la URL** ([ADR 0002](../docs/adr/0002-autorizacion-bd-servicio-en-ruta.md)): toda ruta de trabajo es `/<uuid del servicio>/<área>/…`. No hay «servicio activo» en el estado ni en el navegador: cambiar de servicio es navegar. Rutas fijas fuera de un servicio: `/login`, `/recuperar-contrasena`, `/estado` (página de estado: entorno y comprobación del API) y `/catalogo-ui`.
- **Inicio (`/`, `HomeRoute`):** con un solo servicio lleva a sus Cuadrantes; con varios o ninguno pinta `ChooseServicePage` («Elige un servicio»). No se recuerda el último servicio.
- **Ámbito de servicio (`ServiceScope`, ruta `/:serviceId`):** comprueba con `useMyServices()` que el primer tramo es un servicio del usuario (sin distinguir mayúsculas). Si lo es, publica `useCurrentService()` → `{ service, services }` y pinta `AppShell`; si no, «Página no encontrada» sin menú, sin revelar si el servicio existe. Es solo UX: quien autoriza es el back. `useCurrentService()` solo funciona dentro de `ServiceScope`.
- **Dos layouts:**
  - `AppShell` (dentro de un servicio): `Sidebar` (menú lateral plegable; su estado se recuerda con `useSidebarCollapsed`), `TopBar` (título, vuelta de la ficha y `UserMenu` con el cambio de servicio y «Cerrar sesión»), `NavigationTabs` y el `<main>`, que es la zona que se desplaza (por eso admite el foco) mientras barra y pestañas siguen visibles. Por debajo de 768 px (`md`) el menú fijo se oculta con clases de Tailwind y «Abrir menú» abre `MobileMenu`.
  - `PlainLayout` (fuera de un servicio): el logo arriba, como enlace a `/`, dentro de un único `<main>`. Lo usan las pantallas de acceso, la comprobación de la sesión, «Acceso no autorizado», «Elige un servicio», `/estado`, `/catalogo-ui` y «Página no encontrada» fuera de un servicio. Sirve como ruta de layout o envolviendo contenido.
  - `MeErrorNotice` pinta en el `<main>` de los dos layouts el aviso de que no se han podido cargar los datos del usuario, con «Reintentar».
- **Un único modelo de navegación (`src/app/navigation.ts`):** `NAVIGATION_AREAS` declara las áreas (`rosters`, `staff`, `equity`, `service`), sus pestañas y sus fichas (`worker`, `period`). De él salen el menú, las pestañas, el título, el modo ficha (`resolveNavigation(pathname)`), los enlaces (`areaPath`, `serviceHomePath`, `switchServicePath`) y las rutas de `AppRoutes` (`serviceRoutes()`). En código se dice *area* y *record*, nunca *section* (que en el glosario es `MorningSection`). Como mucho dos niveles: menú lateral y pestañas.
  - **Añadir un área, una pestaña o una ficha:** se declara en `AREAS` de `navigation.ts` (tramo de la URL, clave de i18n e icono) y se añaden sus textos a `es.json` bajo `navigation.*`. Menú, pestañas, título y rutas salen solos; se amplían `navigation.test.ts` y el e2e.
  - **Sustituir un marcador «En progreso» por su pantalla:** hoy `AppRoutes` pinta `<InProgress />` en todas las vistas que genera `serviceRoutes()`. La pantalla nueva nace en su `features/<nombre>/` y el cambio se hace en `AppRoutes`: el elemento de esa ruta (se distingue por su `path` del modelo) pasa a ser la página en lugar del marcador. El layout y el modelo no se tocan, y la página no pinta `<h1>` ni `<main>`.
- **Dónde va el `<h1>`:** dentro de un servicio lo pinta `TopBar` (título del área o de la ficha); las páginas de las vistas no declaran otro. En una ruta que no es una vista del modelo (p. ej. «Página no encontrada») la barra no pinta `<h1>` y lo pone la página. Fuera de un servicio (`PlainLayout`), el `<h1>` es de cada página.
- **Accesibilidad de la navegación:** menú y pestañas son `<nav>` con nombre («Principal», «Pestañas de …») y enlaces con `aria-current="page"`; no se usa `role="tablist"`. El nombre accesible de un control sale de su texto visible (sin `aria-label` que lo contradiga). Lo que Radix pinta en una capa (menú del bloque, nombres del menú plegado) va sin portal, dentro de su región.

## Sesión y rutas protegidas

- `src/auth/authGateway.ts` define `AuthGateway` (`subscribe`, `signIn`, `sendPasswordReset`, `signOut`, `getIdToken`) y la unión de errores (`invalid-credentials` · `too-many-requests` · `network` · `user-disabled` · `unknown`). `src/auth/firebaseAuthGateway.ts` lo implementa con Firebase (persistencia por defecto del SDK; el código propio no toca el almacenamiento del navegador) y conecta con el emulador si hay `VITE_FIREBASE_AUTH_EMULATOR_URL`. No hay alta de cuentas en el front.
- `AuthProvider` (montado en `AppProviders` con el gateway real, o con un doble en los tests) expone `useSession()`: `{ session, signIn, sendPasswordReset, signOut }`, con `session` `loading` · `signedOut` (con `reason: 'expired'` tras un `401`) · `signedIn` (`forbidden` tras un `403`). Al salir de una sesión iniciada vacía el `QueryClient`.
- Rutas públicas: `/login` y `/recuperar-contrasena`. El resto cuelga de `app/RequireSession.tsx`, que lleva al inicio de sesión con la ruta pedida en el `state` del router (nunca en la URL). Las pantallas nuevas protegidas se añaden dentro de esa ruta de layout: las de un servicio, en el modelo de navegación; las demás, bajo `PlainLayout`.
- Los datos del usuario (`/api/v1/me`) se leen con `useSessionMe()` de `app/` (solo con sesión iniciada y sin `403`). `RequireSession` los pide en todas las rutas con sesión, dentro o fuera de un servicio: es lo que detecta el `403` que lleva a «Acceso no autorizado». El nombre se muestra en el bloque de usuario de la barra superior.
- «Cerrar sesión» está en el menú del bloque de usuario y en «Elige un servicio».

## Reglas de negocio

- El front **no** es autoridad: puede mostrar avisos inmediatos, pero la validación definitiva la hace el back y su respuesta prevalece.
- El control de acceso lo aplica el back; las guardas de ruta son solo UX.

## Comandos

```bash
pnpm install
pnpm generate:api   # regenera src/api/schema.gen.ts desde ../docs/contracts/openapi.yaml
pnpm check:api      # comprueba que el cliente generado está al día (lo ejecuta pnpm lint)
pnpm dev            # servidor de desarrollo en http://localhost:5173
pnpm lint           # ESLint + prettier --check (pnpm format:check) + pnpm check:api
pnpm format         # Prettier --write
pnpm typecheck      # tsc -b
pnpm test           # Vitest con cobertura (umbral 80 % en las cuatro métricas)
pnpm build          # tsc + vite build + presupuesto de bundle (JS inicial ≤ 250 kB gzip)
pnpm test:e2e       # Playwright contra vite preview, API simulada con page.route
```

Durante el ciclo TDD: `pnpm exec vitest run <ruta>`.

## Tests unitarios (obligatorios)

**Ninguna tarea está terminada sin al menos un test unitario que la compruebe, que falla sin la implementación.**

- **Herramientas:** Vitest (`jsdom`) + Testing Library (`@testing-library/react`, `user-event`, `jest-dom`) + **MSW**.
- **Ubicación:** junto al fichero que prueba, con sufijo `.test.ts` / `.test.tsx`.
- **Sin red real:** `src/test/setup.ts` arranca el servidor MSW de `src/test/msw/server.ts` con `onUnhandledFrame: 'error'`; una petición sin handler hace fallar el test. Los handlers por defecto (`src/test/msw/handlers.ts`) están tipados con el contrato; cada test los sobrescribe con `server.use(http.get(PING_URL, …))`.
- **Sin Firebase real:** los componentes se prueban con `FakeAuthGateway` (`src/test/FakeAuthGateway.ts`): emite usuario o `null` (`emit`), fija el token (`token-de-prueba` por defecto), fuerza resultados (`signInResult`, `passwordResetResult`) y retiene envíos (`holdSignIn`, `holdPasswordReset`); sus métodos son `vi.fn` para comprobar llamadas. Solo `firebaseAuthGateway.test.ts` usa `vi.mock('firebase/auth')`, y quien monte `AppProviders` mockea `@/auth/firebaseAuthGateway`.
- **Montaje:** `renderWithProviders(ui, { route, queryClient, auth })` y `renderHookWithProviders(hook, { … })` de `src/test/renderWithProviders.tsx` montan `MemoryRouter` (`route` admite `{ pathname, state }`), un `QueryClient` nuevo sin reintentos (`createQueryClient({ retry: false })`), i18n y `AuthProvider` con un `FakeAuthGateway`, que devuelven como `gateway`. `auth`: `{ status: 'signedIn', token? }` (por defecto), `{ status: 'signedOut' }`, `{ status: 'loading' }` o `{ gateway }` con un doble propio. El handler MSW por defecto de `GET /api/v1/me` (`ME_URL`) responde «Ana García».
- **Servicios del usuario:** la opción `services` (`renderWithProviders(ui, { services: [PEDIATRICS, EMERGENCY] })`) fija lo que devuelve `useMyServices()` desde el primer render, también tras cerrar sesión; sirve para probar uno, varios o ningún servicio sin `vi.mock`. Sin la opción se resuelve la lista real (el servicio de ejemplo), que pasa antes por `pending`: hay que esperar con `findBy*`. `src/test/services.ts` da los datos ficticios (`EJ`, `S1` «Pediatría», `S2` «Urgencias», `EXAMPLE_SERVICE`, `PEDIATRICS`, `EMERGENCY`) y `createQueryClientWithFailedServices()` para el estado de error (se pasa como `queryClient`).
- **Rutas y servicio actual:** `LocationProbe` (`src/test/LocationProbe.tsx`) se monta junto a lo que se prueba (`<><AppRoutes /><LocationProbe /></>`) y `currentPath()` devuelve la ruta a la que se ha llegado. `CurrentServiceFromUrl` (`src/test/CurrentServiceFromUrl.tsx`) publica el servicio de la URL para probar por separado una pieza que usa `useCurrentService()` (va como elemento de una ruta `/:serviceId/*`, con la opción `services`).
- **Radix en jsdom:** `src/test/setup.ts` define dobles de `ResizeObserver`, `Element.prototype.hasPointerCapture` y `scrollIntoView`, y borra las preferencias de visualización tras cada test. jsdom no evalúa *media queries*: lo que depende del ancho (menú fijo frente a panel, iniciales en móvil) se comprueba en los e2e.
- **Forma:** `describe('<Unidad>')` + `it('<hace algo> cuando <condición>')`, en Arrange / Act / Assert; sin snapshots como única comprobación; sin esperas arbitrarias (`findBy*` / `waitFor`).

### Receta TDD por tipo de unidad

1. **Función pura (`lib/`, `features/*`)** — test de entradas → salida; RED; implementar; GREEN.
2. **Hook de API (`api/<operación>.ts`)** — `renderHookWithProviders(() => useX())` con `server.use(...)` para cada caso: cargando → éxito, error HTTP (sin reintentos si así se decide), cuerpo inesperado, error de red y URL construida con `VITE_API_BASE_URL`. Ejemplo: `src/api/ping.test.ts`.
3. **Componente** — `renderWithProviders(<X />)` con MSW; buscar por rol y texto accesible (`getByRole`, `getByLabelText`), interactuar con `userEvent` y comprobar lo que se ve. Ejemplo: `src/features/status/ApiStatus.test.tsx`.
4. **Ruta / página** — `renderWithProviders(<AppRoutes />, { route: '/ruta' })` y navegar con `userEvent`. Ejemplo: `src/app/NotFoundPage.test.tsx`.
5. **Regla de lint nueva** — test en `tests/lint/` con `lintFixtures(suite, ficheros)`, que ejecuta ESLint con la configuración real sobre una raíz de prueba generada en `tests/lint/__fixtures__/` (ignorada por git, lint, tsc, cobertura y Vitest: el `exclude` de `vite.config.ts` evita que un fixture `*.test.ts` se ejecute como test).
6. **Script (`scripts/`)** — lógica pura exportada y testeada; el `main` solo lee ficheros y llama a esa lógica.

Al cerrar la tarea: `pnpm lint && pnpm typecheck && pnpm test && pnpm build` en verde. Los e2e con Playwright son **adicionales** para los flujos principales; no sustituyen al unitario.

### E2E con sesión

Todas las vistas salvo las de acceso exigen sesión. Los specs importan `test` y `expect` de [`tests/e2e/support/auth.ts`](tests/e2e/support/auth.ts) (no de `@playwright/test`): su ruta comodín hace **fallar** el test ante cualquier petición no simulada a dominios de Google/Firebase o al back (`http://localhost:8000`). Helpers:

- `mockFirebaseAuth(page, { users })`: simula `accounts:signInWithPassword`, `accounts:lookup`, `accounts:sendOobCode` y el refresco de `securetoken` con un ID token JWT ficticio; devuelve `calls` con las operaciones llamadas.
- `mockMe(page, status, body)` y `mockPing(page, status, body)`: simulan el back (con CORS).
- `signIn(page, email?, password?)`: entra desde `/login` (por defecto con `ANA`). La sesión persiste en IndexedDB durante el test, así que después basta con `page.goto`.

`playwright.config.ts` construye con `VITE_FIREBASE_*` ficticios.

Los e2e solo pueden ver el servicio de ejemplo (la lista es provisional): el cambio de servicio y «Elige un servicio» con varios servicios se prueban en unitarios. Specs: `navigation.spec.ts` (navegación dentro del servicio a 375 y 1280 px), `status.spec.ts` (`/estado` y «Página no encontrada»), `auth.spec.ts` y `ui-catalog.spec.ts`. Los e2e se compilan sin tipos DOM y no tocan el almacenamiento del navegador: la persistencia se comprueba recargando.

## Definición de terminado

- Al menos un test unitario por tarea, que falla sin la implementación.
- Al menos un e2e del flujo principal afectado, revisado a 375 px y 1280 px, sin violaciones de axe en las vistas tocadas.
- `lint`, `typecheck`, `test` (cobertura ≥ 80 %), `build` (presupuesto) y `test:e2e` en verde.

## Guardrails

- No editar `src/api/schema.gen.ts` a mano ni modificar `docs/contracts/`.
- No guardar tokens en el almacenamiento del navegador (lo gestiona el SDK de Firebase); no registrar tokens ni datos personales.
- El almacenamiento del navegador solo se usa desde `src/lib/displayStorage.ts` y solo para datos de visualización (hoy, el menú plegado): nunca tokens, datos personales ni datos de un Servicio. Un dato nuevo se añade al tipo `DisplayPreferences` (lista cerrada, lectura validada y tolerante a fallos); ver el [ADR 0005](../docs/adr/0005-datos-visualizacion-almacenamiento-navegador.md).
- Toda consulta con datos de un Servicio lleva el `serviceId` en su clave de TanStack Query.
- No apuntar a entornos reales (dev/prod) desde tests: unitarios con MSW, e2e con `page.route`.
- No desactivar reglas, tests ni umbrales para hacer pasar algo.
- No añadir dependencias sin justificarlas en el `design.md` del cambio.
