# Design

## Context

Motivación y alcance en [`proposal.md`](proposal.md). Estado actual y restricciones que condicionan el diseño:

- **Layout actual** (`front/src/app/`): `App` pinta `AppHeader` (cabecera de 56 px con el logo centrado, «Hola, <nombre>» y «Cerrar sesión») y un único `<main>` con el `<Outlet />`; también pide `GET /api/v1/me` (`useSessionMe`) y pinta su aviso de error. `AppRoutes` declara `login`, `recuperar-contrasena` y, bajo `RequireSession`, el índice (`HomePage`), `catalogo-ui` (fuera de producción) y `*` (`NotFoundPage`).
- **Router:** React Router v7 en modo librería (`BrowserRouter` + `Routes`), fijado en `front/AGENTS.md`. No hay *data router*, así que no existen `useMatches` ni `handle`.
- **Servicio en la ruta** ([ADR 0002](../../../docs/adr/0002-autorizacion-bd-servicio-en-ruta.md)): los endpoints de datos de un Servicio serán `/api/v1/services/{service_id}/…`, cambiar de Servicio es cambiar ese identificador y «las URLs del front identifican el Servicio». Sin acceso, el back responde `404` para no revelar si el Servicio existe.
- **Sin servicios todavía:** el back solo tiene la tabla `users` y el contrato solo `GET /api/v1/me` (`name`, `email`, `is_super_admin`). No hay endpoint de servicios ni rol. **No se modifica ningún contrato.**
- **Capas** (ADR 0004): `app` importa de todas; `features/X` no importa de `app` ni de otra `feature`; `api` solo de `api` y `lib`; `test/` puede importar de `api`.
- **Lint:** `localStorage` y `sessionStorage` están prohibidos en todo el código (también en tests y en `tests/`) con `no-restricted-globals` y `no-restricted-properties`.
- **Presupuesto:** JS inicial ≤ 250 kB gzip; el último build midió ≈125 kB.
- **Tests:** unitarios en jsdom (sin *media queries* reales) y e2e con Playwright a 375 y 1280 px con axe.

## Goals / Non-Goals

**Goals:**

- Que la URL diga siempre sobre qué Servicio se trabaja, para que cambiar de servicio, recargar y compartir un enlace no dependan de ningún estado oculto.
- Una única descripción declarativa de la navegación de la que salgan el menú, las pestañas, el título, el modo ficha y las rutas, para que no puedan desincronizarse.
- Que el día que exista el endpoint de servicios solo cambie el origen de la lista.
- Que cada tarea futura sustituya un marcador «En progreso» por su pantalla sin tocar el layout.
- Permitir datos de visualización en el almacenamiento del navegador con una barrera automática que lo acote a un fichero.

**Non-Goals:**

- Servicios reales, pertenencias y alta de servicios (contrato y back, issue aparte).
- Navegación por rol (Trabajador): no hay rol en el contrato.
- Recordar el último servicio usado, buscar en la lista de servicios, migas de pan o un tercer nivel de navegación.
- Sincronizar la preferencia del menú entre pestañas del navegador o entre dispositivos.
- Título del documento por página: sigue siendo «Turnix».
- Crear carpetas `features/` vacías para las áreas: cada una nacerá con su primera pantalla real.

## Decisions

### D1. El Servicio es el primer tramo de la URL

- Rutas de trabajo: `/:serviceId/<área>/…`. `/:serviceId` redirige con `replace` a `/:serviceId/cuadrantes`.
- Sin prefijo (`/servicios/<uuid>/…`): lo pidió así el humano y las rutas fijas (`/login`, `/recuperar-contrasena`, `/estado`, `/catalogo-ui`) ganan por ser estáticas; un UUID nunca coincide con ellas.
- `ServiceScope` (en `app/`) es el elemento de la ruta `:serviceId`. Con la lista de servicios del usuario (D2):
  - `pending` → indicador de carga, sin menú.
  - `error` → aviso con «Reintentar», sin menú.
  - `serviceId` no está en la lista → `NotFoundPage` sin menú. No se distingue «no existe» de «sin acceso», igual que el `404` del back.
  - está en la lista → publica el servicio actual en un contexto (`useCurrentService()` → `{ service, services }`) y pinta `AppShell` (D5).
- No se valida el formato del UUID aparte: basta con que no esté en la lista. Por eso `/cualquier/ruta` también acaba en «Página no encontrada».
- La comparación del identificador no distingue mayúsculas de minúsculas.

- *Alternativa:* guardar el «servicio activo» en el estado de la aplicación o en el navegador. Descartada: contradice el ADR 0002, dos pestañas no podrían trabajar en servicios distintos y un enlace compartido no diría a qué servicio se refiere.
- *Alternativa:* el servicio como parámetro de consulta (`?servicio=`). Descartada: se pierde al navegar si un enlace lo olvida.

### D2. Lista de servicios del usuario: fuente provisional tras la interfaz definitiva

- `src/api/services.ts` exporta `useMyServices({ enabled })`, un hook de TanStack Query (`queryKey: ['services']`) que devuelve `ServiceSummary[]` (`{ id, name }`) con los estados habituales (`pending` · `success` · `error`).
- Hoy su `queryFn` no hace ninguna petición: resuelve `[{ id: '00000000-0000-4000-8000-000000000001', name: 'Servicio de ejemplo' }]`. Cuando exista el endpoint, solo cambian la `queryFn` y el tipo, que pasará a importarse de `schema.gen.ts`.
- `ServiceSummary` se declara a mano **solo** mientras no haya contrato: es la única excepción a «los tipos de la API no se redefinen» y desaparece con el endpoint.
- La lista se descarta al cerrar sesión con el `queryClient.clear()` que ya existe.
- **Tests:** `renderWithProviders` admite `services` y siembra con ella la caché de esa consulta (por defecto, el servicio de ejemplo). Así los tests unitarios cubren uno, varios y ningún servicio sin red ni `vi.mock`. Los e2e solo pueden ver el servicio de ejemplo: el selector y «Elige un servicio» con varios servicios se verifican en unitarios.

- *Alternativa:* añadir ya el endpoint al contrato y al back. Descartada por el humano para esta issue: exige tablas de servicios y pertenencias, alta de servicios y tests de aislamiento.
- *Alternativa:* una constante en `lib/` en lugar de un hook en `api/`. Descartada: obligaría a reescribir a todos sus consumidores cuando la lista sea asíncrona.

### D3. Inicio y elección de servicio

- La ruta índice (`/`) la resuelve `HomeRoute` (en `app/`) con `useMyServices`: un servicio → `<Navigate replace to="/<id>/cuadrantes" />`; varios o ninguno → `ChooseServicePage`.
- `ChooseServicePage` vive en `src/features/services/`: encabezado «Elige un servicio», la lista como enlaces a `/<id>/cuadrantes` y «Cerrar sesión». Sin servicios muestra el aviso y «Cerrar sesión». Se pinta en el layout sin menú (D5).
- No se recuerda el último servicio (decisión del humano): quien tiene varios elige cada vez que entra por `/`; un enlace directo a `/<uuid>/…` se salta la elección.

### D4. Un modelo declarativo de navegación y funciones puras que lo resuelven

`src/app/navigation.ts` declara las áreas, sus pestañas y sus fichas, y exporta:

- `NAVIGATION_AREAS`: las cuatro entradas del menú en orden, con `id` (`rosters` · `staff` · `equity` · `service`), tramo de ruta, clave de i18n del título, icono y pestañas.
- `resolveNavigation(pathname)`: función pura que toma el primer tramo como `serviceId` y devuelve una unión discriminada (convención de `front/AGENTS.md`):
  - `{ kind: 'area', serviceId, area, titleKey, tabs }`
  - `{ kind: 'record', serviceId, area, record: 'worker' | 'period', titleKey, back: { to, areaTitleKey }, tabs }`
  - `{ kind: 'other', serviceId }` para cualquier ruta del servicio que no sea una vista.

  Cada pestaña es `{ id, labelKey, to }`, con el `to` completo (servicio e identificador de ficha incluidos).
- `areaPath(serviceId, area)`: la ruta de entrada de un área (con su primera pestaña si la tiene).
- `switchServicePath(pathname, targetServiceId)`: la ruta equivalente en otro servicio. Conserva área y pestaña; desde una ficha o desde `other`, va al área (o a Cuadrantes).
- Las rutas hijas de `:serviceId` en `AppRoutes` se generan recorriendo el mismo modelo.

| Área (`id`) | Tramo | Pestañas del área | Ficha | Pestañas de la ficha |
|---|---|---|---|---|
| Cuadrantes (`rosters`) | `cuadrantes` | — | `period`: `cuadrantes/:periodId` | `peticiones` · `cuadrante` |
| Plantilla (`staff`) | `plantilla` | — | `worker`: `plantilla/:workerId` | `datos` · `contrato` · `actividades` · `equidad` |
| Equidad (`equity`) | `equidad` | `anual` · `periodo` | — | — |
| Servicio (`service`) | `servicio` | `perfiles` · `mananas` · `guardias` · `calendario` | — | — |

Los identificadores son de interfaz (decisión del humano): no entran en `docs/glossary.md`. En código se habla de *area* y *record*, nunca de *section*, que en el glosario es `MorningSection`.

- `equidad`, `servicio`, `plantilla/:workerId` y `cuadrantes/:periodId` redirigen con `replace` a su primera pestaña, para no romper el botón atrás.
- Las catorce rutas de vista pintan `InProgress` (D10). Una ruta del servicio que no está en el modelo muestra `NotFoundPage` dentro del layout.
- `:workerId` y `:periodId` son textos opacos: el front no los valida ni pide datos con ellos.

- *Alternativa:* `handle` en las rutas y `useMatches`. Descartada: exige pasar a un *data router*, un cambio de arquitectura que no pide esta tarea.
- *Alternativa:* que cada página declare su título y sus pestañas (contexto o portal). Descartada: la barra parpadearía al montar y nada impediría un tercer nivel.
- *Alternativa:* una carpeta `features/<área>/` por entrada con una página que solo pinta el marcador. Descartada: catorce ficheros sin comportamiento.

### D5. Dos layouts: `AppShell` dentro de un servicio y `PlainLayout` fuera

- `App` queda como ruta raíz que fija el título del documento y pinta el `<Outlet />`.
- `AppShell`: menú lateral, barra superior, pestañas y un único `<main>` con el aviso de error de `/me` y el `<Outlet />`. Solo lo pinta `ServiceScope`, porque los enlaces del menú necesitan un servicio.
- `PlainLayout`: el logo arriba, como enlace a `/`, y un `<main>` centrado. Lo usan `/login`, `/recuperar-contrasena`, el indicador de carga, «Acceso no autorizado», «Elige un servicio», `/estado`, `/catalogo-ui` y «Página no encontrada» fuera de un servicio. Se puede usar como ruta de layout o envolviendo contenido (lo necesitan `RequireSession` y `ServiceScope`).
- `RequireSession` pide `GET /api/v1/me` (`useSessionMe`) en **todas** las rutas con sesión, no solo dentro de un servicio: es lo que detecta el `403` que lleva a «Acceso no autorizado». El aviso de error de `/me`, con «Reintentar», se pinta en el `<main>` de los dos layouts.
- `Logo` (en `app/`): variantes `full` (símbolo y nombre) y `symbol`, con nombre accesible «Turnix» una sola vez. No incluye el enlace: lo pone quien lo usa.
- `AppHeader` y su test desaparecen; sus comprobaciones pasan a los tests del bloque de usuario y de los layouts.

- *Alternativa:* menú lateral también fuera de un servicio (`/estado`, «Elige un servicio»). Descartada: sus entradas no tendrían a dónde apuntar.

### D6. Regiones y semántica

- Menú lateral: `<aside>` con `<nav aria-label="Principal">`. La entrada activa lleva `aria-current="page"` y un estilo que no depende solo del color (fondo `turnix-blue` más peso de letra). El área activa se decide con `resolveNavigation`, no con la coincidencia de URL de `NavLink`, para que valga igual en una pestaña y con una ficha abierta.
- Barra superior: `<header>` (`banner`), de 64 px, con el botón ☰ (solo en móvil), el enlace de vuelta (solo en ficha), el `<h1>` del título y el bloque de usuario. Con `kind: 'other'` no pinta `<h1>`: lo pone la página.
- El desplazamiento vertical ocurre dentro del `<main>`; la barra y las pestañas quedan fuera de la zona que se desplaza y por eso siguen visibles. Como es una zona desplazable, el `<main>` admite el foco (`tabIndex={0}`) para poder desplazarlo con el teclado (WCAG 2.1.1).
- Pestañas: `<nav aria-label="Pestañas de <título>">` con enlaces y `aria-current="page"`, con `overflow-x: auto`. **No** se usa `role="tablist"`: ese patrón es para paneles que cambian sin navegar y su teclado (flechas) choca con unos enlaces que sí cambian la URL.
- El enlace de vuelta muestra «← Plantilla» y tiene el nombre accesible «Volver a Plantilla»; la flecha es un icono decorativo.
- Foco visible con los anillos ya usados (`focus-visible:ring-abyss`). Si hace falta un color nuevo, se declara como token en `src/index.css` y se añade a `src/app/theme.test.ts`.

### D7. Menú plegable

- `useSidebarCollapsed()` (en `app/`) devuelve `{ collapsed, toggle }`: lee el valor inicial de D8 de forma síncrona, para que el menú no «salte» al cargar, y lo guarda en cada cambio. Es una preferencia del navegador: vale para todos los servicios.
- Ancho de 240 px desplegado y 64 px plegado. La transición se desactiva con `prefers-reduced-motion`.
- Botón al pie del menú con `aria-expanded` y el nombre «Plegar menú» / «Desplegar menú».
- Plegado, el texto de cada entrada queda solo para lectores de pantalla y un `Tooltip` de Radix lo muestra al pasar el ratón o al recibir el foco. Desplegado no hay *tooltips*.
- Por debajo de 768 px el estado plegado no se aplica (D9).

### D8. Datos de visualización en el almacenamiento del navegador

**Regla nueva** (decisión del humano): `localStorage` y `sessionStorage` se pueden usar para datos de visualización, pero solo desde `src/lib/displayStorage.ts`. El resto del código usa sus funciones.

- Criterio: `localStorage` para lo que se recuerda entre visitas; `sessionStorage` para lo que solo dura la sesión de la pestaña. Nunca tokens, datos personales ni datos de un Servicio.
- Hoy el módulo solo ofrece preferencias persistentes, que es lo único que se necesita:
  - Tipo `DisplayPreferences = { sidebarCollapsed: boolean }`, con valores por defecto `{ sidebarCollapsed: false }`. El tipo es la lista cerrada de lo que se guarda.
  - `readDisplayPreferences()`, `writeDisplayPreferences(patch)` y `clearDisplayPreferences()`.
  - Una sola clave de `localStorage`, `turnix.displayPreferences`, con un objeto JSON.
  - Al leer valida campo a campo: lo que no es del tipo esperado vuelve a su valor por defecto y las claves desconocidas se descartan (al volver a guardar desaparecen).
  - Todo acceso va en `try`/`catch`: con el almacenamiento bloqueado (modo privado, cuota, política del navegador) se devuelven los valores por defecto y guardar no hace nada.
- El primer dato que solo deba durar la sesión de la pestaña añadirá aquí su función con `sessionStorage`; el lint ya lo permite en este fichero.
- `src/test/setup.ts` llama a `clearDisplayPreferences()` tras cada test para aislarlos.

**Lint** (`front/eslint.config.ts`):

- `forbiddenRules` recibe si el almacenamiento del navegador está permitido. Un bloque específico permite los globales `localStorage` y `sessionStorage` **solo** en `**/src/lib/displayStorage.ts` y en su test `displayStorage.test.ts`, que necesita preparar e inspeccionar el almacenamiento.
- `window.localStorage` y `window.sessionStorage` siguen prohibidos en todas partes: el módulo usa los globales.
- El mensaje de la regla pasa a nombrar las dos alternativas: la sesión la gestiona Firebase y los datos de visualización van por `lib/displayStorage`.
- El resto de tests y los e2e no tocan el almacenamiento: comprueban la persistencia volviendo a montar o recargando.

La regla se registra en el ADR 0005 (tarea de `docs`).

- *Alternativa:* permitirlos en cualquier fichero y dejar el criterio a la revisión humana. Descartada por el humano: se pierde la barrera automática contra guardar un token por descuido.
- *Alternativa:* guardar la preferencia en el back. Descartada: exige contrato, tabla y endpoint para un dato de presentación.
- *Alternativa:* una *cookie*. Descartada: viajaría al servidor en cada petición sin que nadie la necesite allí y sería otra API de almacenamiento que acotar con el lint.
- *Alternativa:* no recordarlo. Descartada: la issue lo pide como criterio de aceptación.

### D9. Bloque de usuario, cambio de servicio y panel móvil

- **Bloque de usuario:** `DropdownMenu` de Radix. El disparador es un botón con dos líneas (el nombre del Servicio actual, destacado, y el nombre del usuario) y un círculo con las iniciales; por debajo de 768 px se ven solo las iniciales. Su nombre accesible es el propio texto del botón (Servicio, nombre e iniciales), sin `aria-label`: un `aria-label` distinto del texto visible incumple WCAG 2.5.3. Por debajo de 768 px el Servicio y el nombre quedan solo para lectores de pantalla.
- **Menús dentro de su región:** el menú del bloque no es modal y se pinta sin portal, dentro de la barra superior; el `Tooltip` del menú plegado, también sin portal, dentro del menú lateral. Así no queda contenido fuera de una región ni se oculta el resto de la página a los lectores de pantalla (lo detectó axe en los e2e).
- **Contenido del menú:** cabecera no interactiva con Servicio y nombre; si hay más de un servicio, el grupo «Cambiar de servicio» como lista de opción única (`menuitemradio`, con el actual marcado), con altura máxima y desplazamiento propio; al final, siempre visible, «Cerrar sesión».
- **Cambiar de servicio:** `navigate(switchServicePath(location.pathname, id))` (D4). No hay más estado que la URL.
- **Cerrar sesión:** igual que hoy (`navigate('/login', { replace: true })` y `signOut()`).
- **Estados de `/me`:** en `pending` o `error` el bloque no muestra nombre ni iniciales (icono de usuario) y sigue ofreciendo el cambio de servicio y «Cerrar sesión».
- **Iniciales:** `getInitials(name)` en `lib/`: primera letra de las dos primeras palabras, en mayúsculas («Ana García» → «AG»; «ana» → «A»; vacío → cadena vacía).
- **Panel móvil:** `Dialog` modal de Radix que entra desde la izquierda con el logo, la misma navegación (siempre desplegada) y «Cerrar menú». Se cierra al cambiar `location.pathname`, con Escape, al pulsar fuera o con su botón; Radix atrapa el foco y lo devuelve a «Abrir menú». El título accesible del diálogo es «Menú principal».
- **Punto de corte:** `md` de Tailwind (768 px). Por debajo, menú fijo oculto y ☰ visible; por encima, al revés. Se resuelve con clases, no con JavaScript, para no parpadear al cargar.

- *Alternativa:* `<details>`, `popover` y `<dialog>` nativos. Descartada: habría que escribir a mano la gestión del foco, el cierre con Escape, la navegación con flechas y el bloqueo del desplazamiento, que es donde nacen los fallos de accesibilidad.
- *Alternativa:* un selector de servicio aparte en el menú lateral. Descartada: el nombre del Servicio ya está en el bloque de la barra superior, que es donde se espera poder cambiarlo.

### D10. Marcador «En progreso»

`InProgress` en `components/`: icono decorativo, «En progreso» y «Estamos construyendo esta pantalla.». No pinta encabezado (el `<h1>` es el de la barra superior). Se añade al catálogo `/catalogo-ui`, como pide `front/AGENTS.md`.

### D11. La portada pasa a ser la página de estado

`features/home/` se renombra a `features/status/` (`StatusPage` y `ApiStatus`) y se sirve en `/estado`, con sesión, fuera de cualquier servicio y sin menú. `usePing` solo se usa ahí: la página inicial deja de llamar a `GET /api/v1/ping`.

### D12. Iconos con `lucide-react`

Iconos orientativos: Cuadrantes `CalendarDays`, Plantilla `Users`, Equidad `Scale`, Servicio `Settings`; plegar y desplegar `PanelLeftClose` / `PanelLeftOpen`; `Menu`, `X`, `ArrowLeft`, `ChevronDown`, `Check`, `LogOut`, `User` y, para el marcador, `Construction`. Siempre con importaciones con nombre y `aria-hidden`: el nombre accesible lo da el texto del control.

### D13. Dependencias nuevas

| Paquete | Para qué | Por qué |
|---|---|---|
| `lucide-react` | Iconos (D12) | Decisión del humano. Juego coherente, licencia ISC, sin scripts de instalación; solo entra en el bundle cada icono importado (≈1 kB). Las próximas pantallas necesitarán muchos más. |
| `@radix-ui/react-dropdown-menu` | Menú del bloque de usuario y cambio de servicio | Previsto en el stack de `front/AGENTS.md` («primera funcionalidad que necesite desplegables propios»). Roles, opción única, flechas, Escape y foco resueltos y probados. |
| `@radix-ui/react-dialog` | Panel móvil | Atrapa y devuelve el foco, bloquea el desplazamiento y oculta el resto a los lectores de pantalla. |
| `@radix-ui/react-tooltip` | Nombre de las entradas con el menú plegado | Aparece con ratón **y** con foco y se cierra con Escape (WCAG 1.4.13), cosa que el atributo `title` no hace. |

- Ninguna trae scripts de instalación, así que `allowBuilds` de `pnpm-workspace.yaml` no cambia. Si `pnpm install --frozen-lockfile` dijera lo contrario, se deniegan ahí explícitamente.
- Coste estimado: entre 30 y 40 kB gzip en total (las tres primitivas comparten base). Es una estimación: el dato real lo da `pnpm build`, que falla por encima de 250 kB.
- *Alternativa:* el paquete unificado `radix-ui`. Descartada: tres paquetes explícitos dejan claro en `package.json` qué primitivas se usan.
- *Alternativa:* SVG en línea para los iconos. Descartada por el humano (punto abierto 2 de la issue).

### D14. Textos

Todo en `src/i18n/es.json`: `navigation.*` (nombre «Principal», áreas, pestañas, fichas, «Volver a {{area}}», «Pestañas de {{title}}»), `layout.*` (plegar, desplegar, abrir y cerrar menú, «Menú principal», nombre accesible del bloque de usuario, «Cambiar de servicio»), `services.*` («Elige un servicio», aviso sin servicios) e `inProgress.*`. Se retira `layout.greeting`. El nombre «Servicio de ejemplo» no es un texto de interfaz sino un dato de la fuente provisional (D2), como lo será el nombre que devuelva el back. Los títulos «Trabajador» y «Periodo» son genéricos hasta que existan los datos.

### D15. Estrategia de tests

- **Unitarios (jsdom):** el comportamiento de cada pieza —modelo de navegación, almacenamiento, lista de servicios, ámbito de servicio, inicio y elección, menú lateral, pestañas, barra superior, bloque de usuario y cambio de servicio, panel móvil, rutas y layouts—. jsdom no evalúa *media queries*: lo que dependa del ancho se comprueba en e2e.
- **Varios servicios:** solo en unitarios, con `renderWithProviders({ services })` (D2).
- **Radix en jsdom:** hacen falta dobles de `ResizeObserver`, `Element.prototype.hasPointerCapture` y `scrollIntoView` en `src/test/setup.ts`.
- **Lint:** fixtures nuevos en `tests/lint/forbidden.test.ts` para la regla de almacenamiento (D8).
- **E2E (375 y 1280 px):** un `navigation.spec.ts` con los criterios de aceptación de la issue y axe, sobre el servicio de ejemplo; `home.spec.ts` pasa a `status.spec.ts` (`/estado`); se adaptan `auth.spec.ts` y `ui-catalog.spec.ts` al bloque de usuario y a los layouts nuevos.

### D16. Aislamiento multi-tenant

- Este cambio **no lee ni escribe datos de ningún Servicio**: el nombre del servicio de ejemplo es un dato fijo del front y las rutas de ficha no piden nada al back.
- Llevar el Servicio en la URL es lo que permitirá construir las llamadas `/api/v1/services/{service_id}/…` (ADR 0002) sin estado oculto. Cuando lleguen, cada consulta de TanStack Query con datos de un Servicio MUST llevar el `serviceId` en su clave, para que cambiar de servicio nunca muestre datos del anterior (PRD §3). Queda anotado en `front/AGENTS.md` en la tarea de documentación.
- Que el front muestre «Página no encontrada» para un servicio que no está en la lista es solo UX: quien autoriza es el back, en cada petición.
- La preferencia guardada (menú plegado) es del navegador, no de un usuario ni de un tenant, y no contiene ningún identificador de servicio.

## Risks / Trade-offs

- **[El «Servicio de ejemplo» llega a un entorno real]** → Es provisional y está en la propuesta; la issue de contrato + back lo sustituye. No hay usuarios finales hasta entonces.
- **[El selector y «Elige un servicio» no se pueden probar en e2e ni a mano con datos reales]** → Se cubren con tests unitarios que siembran varios servicios; la revisión manual con datos reales queda para la issue que traiga el endpoint.
- **[La forma provisional de `ServiceSummary` no coincide con el contrato futuro]** → Solo son `id` y `name`; el tipo vive en un único fichero y lo consumen pocas piezas.
- **[URLs largas e ilegibles por el UUID]** → Lo pide el humano y es coherente con el ADR 0002; un alias legible exigiría unicidad y resolución en el back.
- **[La regla de almacenamiento se usa para algo más que datos de visualización]** → El lint la acota a un fichero, el tipo `DisplayPreferences` es una lista cerrada y el ADR 0005 fija el criterio. Ampliarla es un cambio visible en la revisión.
- **[Las dependencias nuevas se comen el margen del bundle]** → `pnpm build` mide y falla por encima de 250 kB; hay ≈125 kB de margen. Si se acercara, el panel móvil puede cargarse con `lazy`.
- **[Radix falla en jsdom por APIs que no existen]** → Dobles en `src/test/setup.ts` (D15); el comportamiento real se verifica en los e2e.
- **[Se reescriben muchos e2e (cabecera, «Hola, …», portada)]** → Se adaptan en la misma tarea que cierra el front y la verificación integral los ejecuta todos.
- **[Enlaces y guías que apuntaban a la portada]** → `/` sigue existiendo y lleva al inicio; las guías pasan a `/estado` en las tareas de `docs` y `arch`.

## Migration Plan

- Solo front y documentación; no hay datos que migrar ni orden de despliegue entre componentes.
- Tras desplegar, la comprobación del API en el navegador se hace en `https://<site>.web.app/estado` (guías actualizadas en este cambio).
- **Vuelta atrás:** revertir la PR. La clave `turnix.displayPreferences` que quede en algún navegador es inofensiva y el código anterior no la lee.

## Open Questions

- ¿Debe seguir existiendo `/estado` cuando haya pantallas reales, o pasará a una zona de administración de la plataforma? No afecta a este cambio.
- Cuando exista el endpoint de servicios, ¿el Superadministrador verá todos los servicios en la misma lista o tendrá una pantalla propia de plataforma? Lo decide la issue de contrato + back; aquí la lista es la que devuelva la fuente.
