# AGENTS.md — front/

Lee primero el [`AGENTS.md` de la raíz](../AGENTS.md). Este fichero define cómo se programa la aplicación web y sus guardrails propios. Solo modificas ficheros dentro de `front/`.

## Propósito

Aplicación web responsive de Turnix, servida como SPA estática desde **Firebase Hosting**.

- **Escritorio** (Administrador): configuración del servicio, periodos, ejecución del generador, editor manual de cuadrantes, matriz de equidad, publicación y exportaciones.
- **Móvil** (Trabajador): consulta de turnos, balance anual por día, actividades fijas, elección de bloque de festivos, envío de peticiones y exportación .ics.

## Stack

- **React.js 18 + TypeScript** (modo `strict`) con **Vite**. Todo el código es `.ts` / `.tsx`; no se admite JavaScript.
- **React Router** para navegación.
- **TanStack Query** para el estado del servidor; estado local con React (sin store global salvo necesidad justificada).
- Cliente de API **generado** desde `docs/contracts/openapi.yaml` (`openapi-typescript` + `openapi-fetch`). No se escriben tipos de API a mano.
- **Firebase Auth** (SDK web) para el inicio de sesión; el ID token se envía al back en cada petición.
- Estilos: **Tailwind CSS**; componentes accesibles sobre primitivas headless (p. ej. Radix UI).
- Formularios: **react-hook-form** + **zod**.
- i18n: **react-i18next**, español como idioma por defecto.
- Calidad: **ESLint**, **Prettier**, **Vitest** + **Testing Library**, **Playwright** para e2e, **MSW** para mocks de API.
- Gestor de paquetes: **pnpm**.

## Estructura

```
front/
├── package.json
├── vite.config.ts
├── firebase.json             ← configuración de Hosting (rewrites SPA, cabeceras)
├── src/
│   ├── app/                  ← router, providers, layout
│   ├── api/                  ← cliente generado + hooks de TanStack Query
│   ├── auth/                 ← Firebase Auth, guardas de ruta por rol
│   ├── features/             ← una carpeta por funcionalidad (config, workers, periods, roster-editor, equity, requests...)
│   ├── components/           ← componentes UI reutilizables sin lógica de dominio
│   ├── i18n/                 ← textos en español
│   └── lib/                  ← utilidades (fechas, formato)
└── tests/
    └── e2e/                  ← Playwright
```

## Convenciones

- Código e identificadores en inglés; **todo texto visible en español** y en ficheros de i18n, nunca literal en componentes.
- Nombres del glosario ([`docs/glossary.md`](../docs/glossary.md)) en tipos y componentes.
- Componentes funcionales y hooks; un componente por fichero; `features/*` no importan de otras `features/*` (lo compartido va a `components/` o `lib/`).
- Fechas con zona `Europe/Madrid`; usar `date-fns` — nunca aritmética manual de fechas.

### TypeScript

- `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`.
- Prohibido `any` (`@typescript-eslint/no-explicit-any` en error); usar `unknown` y estrechar el tipo. Nada de `@ts-ignore`; `@ts-expect-error` solo con comentario justificativo.
- Props de componentes tipadas con `type` explícito; los tipos de la API se importan del cliente generado, no se redefinen.
- Uniones discriminadas para estados (p. ej. estado de una ejecución del solver) en lugar de booleanos sueltos.
- Configuración por variables `VITE_*`; solo valores públicos (la config web de Firebase es pública, los secretos no existen en el front).

## UX y diseño

- **Mobile-first** para las vistas de Trabajador; el editor de cuadrantes está optimizado para escritorio pero no se rompe en móvil.
- Usuarios no técnicos: lenguaje claro, sin jerga técnica, confirmaciones antes de acciones irreversibles (publicar).
- Los diagnósticos del solver y las violaciones de reglas duras se muestran tal y como los explica el back, señalando el día y el puesto afectados.
- Accesibilidad **WCAG 2.1 AA**: navegación por teclado, contraste, etiquetas, no depender solo del color (importante en el calendario de turnos).
- Estados de carga, vacío y error en todas las vistas con datos.

## Reglas de negocio

- El front **no** es autoridad: puede mostrar avisos inmediatos en el editor manual, pero la validación definitiva la hace el back y su respuesta prevalece.
- No se oculta información por seguridad solo en el cliente: el control de acceso lo aplica el back; las guardas de ruta son solo UX.

## Comandos

```bash
pnpm install
pnpm generate:api        # regenera el cliente desde ../docs/contracts/openapi.yaml
pnpm dev
pnpm lint && pnpm typecheck
pnpm test                # Vitest
pnpm test:e2e            # Playwright (con MSW o emuladores de Firebase)
pnpm build
```

## Tests unitarios (obligatorios)

**Ninguna tarea está terminada sin al menos un test unitario que la compruebe.**

- **Herramienta:** **Vitest** (entorno `jsdom`) + **Testing Library** (`@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`).
- **Ubicación:** junto al fichero que prueba, con sufijo `.test.ts` / `.test.tsx` (p. ej. `features/requests/RequestForm.tsx` → `features/requests/RequestForm.test.tsx`).
- **Qué cuenta como unitario:** sin backend real, sin Firebase real y sin navegador real. Las llamadas a la API se interceptan con **MSW**; Firebase Auth se sustituye por un mock del módulo `auth/`. Cada test monta lo mínimo (un componente, un hook o una función) con un helper `renderWithProviders` (router + QueryClient + i18n).
- **Qué se prueba según el tipo de código:**
  - Funciones puras de `lib/` y de `features/*` (formato de fechas, cálculo de la matriz para mostrar, agrupación de turnos): entradas → salida.
  - Hooks (`api/`, `features/*/hooks`): con `renderHook`, comprobando estados de carga, éxito y error.
  - Componentes: comportamiento visible para el usuario, no detalles internos. Se buscan elementos por rol y texto accesible (`getByRole`, `getByLabelText`), se interactúa con `userEvent` y se comprueba lo que aparece en pantalla (p. ej. al enviar una petición sin fecha se muestra el error; si el back devuelve una violación de saliente, el aviso aparece en el día correcto).
  - Guardas de ruta: un Trabajador no ve las pantallas de Administrador.
- **Forma del test:** `describe('<Componente>')` + `it('<hace algo> cuando <condición>')`, en *Arrange / Act / Assert*; sin snapshots como única comprobación; sin esperas arbitrarias (`findBy*` / `waitFor`).
- **Ciclo:** se escribe el test primero, se ve fallar, se implementa y se ve pasar (TDD). Un bug corregido lleva un test que lo reproduce.
- **Comando:** `pnpm test` (Vitest) debe pasar en verde antes de dar la tarea por cerrada; el informe final indica qué tests se añadieron.

Los tests e2e con Playwright son **adicionales** para los flujos principales, pero no sustituyen al unitario.

## Definición de terminado

- **Al menos un test unitario por tarea** según la sección anterior, que falla sin la implementación.
- Al menos un e2e del flujo principal afectado.
- Revisado en anchura móvil (375 px) y escritorio (1280 px).
- Sin errores de accesibilidad detectables con `@axe-core/playwright` en las vistas tocadas.
- `lint`, `typecheck`, `test` y `build` en verde.

## Guardrails

- No editar el cliente generado a mano; si no encaja con el back, el problema está en el contrato: para y repórtalo.
- No modificar `docs/contracts/`.
- No guardar tokens en `localStorage` manualmente (lo gestiona el SDK de Firebase); no registrar tokens ni datos personales en consola.
- No apuntar a entornos reales (dev/prod) desde tests.
- No añadir dependencias pesadas sin justificarlo en el `design.md` del cambio (vigilar el tamaño del bundle).