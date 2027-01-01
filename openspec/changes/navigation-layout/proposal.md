# Proposal

## Why

La issue [#43](https://github.com/iduetxe/Turnix/issues/43) pide el esqueleto de navegación del que colgarán las funcionalidades del PRD. Hoy el front solo tiene el inicio de sesión y una portada con el logo centrado; sin un layout común, cada pantalla nueva tendría que inventar su propia navegación.

Este cambio crea **solo el layout**: el Servicio en la URL, el cambio entre servicios, el menú lateral plegable, la barra superior, las pestañas por URL, las rutas y los iconos. El contenido de cada vista es un marcador «En progreso».

Cubre el PRD §3 (acciones del Administrador del Servicio, que son las áreas del menú, y el cambio de servicio del Superadministrador, que «nunca mezcla datos de servicios distintos en una misma vista»), §5.1–§5.5 (las áreas en las que se reparte el alcance funcional), §6 (aplicación responsive y accesible, con aislamiento entre servicios) y §8 (facilidad de uso para perfiles no técnicos). Aplica al front la decisión del [ADR 0002](../../../docs/adr/0002-autorizacion-bd-servicio-en-ruta.md): el Servicio va en la ruta y cambiar de Servicio es cambiar su identificador.

## What Changes

- **front/**
  - **Servicio en la URL** (ampliación pedida por el humano al revisar el plan): toda ruta de trabajo empieza por el UUID del Servicio (`/<uuid>/cuadrantes`, `/<uuid>/servicio/guardias`…). Un UUID al que el usuario no tiene acceso, o un primer tramo que no es un servicio, muestra «Página no encontrada» sin revelar si existe.
  - **Cambio de servicio**: el menú del bloque de la barra superior lista los servicios del usuario y permite cambiar conservando el área y la pestaña. `/` lleva a los Cuadrantes del servicio si solo hay uno y, si hay varios, muestra la pantalla «Elige un servicio».
  - **Lista provisional de servicios**: el contrato todavía no expone los servicios del usuario, así que la lista sale de una fuente provisional del front con un único «Servicio de ejemplo» (UUID fijo). Queda tras la misma interfaz que usará el endpoint real; el selector y la pantalla de elección se prueban con varios servicios en los tests unitarios.
  - **Menú lateral** con cuatro entradas con icono y texto —Cuadrantes (inicio), Plantilla, Equidad y Servicio— que marca la entrada activa. El logo de Turnix pasa a la cabecera del menú. Se pliega a solo iconos (con nombre accesible y visible al pasar el ratón o al recibir el foco); aparece desplegado la primera vez y recuerda el estado entre visitas.
  - **Barra superior**: a la izquierda el título del área; a la derecha un bloque con el nombre del Servicio y, debajo, el nombre del usuario, que abre un menú con el cambio de servicio y «Cerrar sesión». **BREAKING** (interfaz): desaparecen la cabecera con el logo centrado, el «Hola, <nombre>» y el botón suelto de cerrar sesión.
  - **Pestañas con URL propia** (segundo y último nivel): Equidad (Acumulado anual · Periodo actual) y Servicio (Perfiles · Mañanas · Guardias · Calendario). Funcionan el botón atrás, la recarga y los enlaces directos.
  - **Modo ficha**: las rutas de un trabajador (Datos y perfiles · Contrato y cuotas · Actividades fijas · Equidad) y de un periodo (Peticiones · Cuadrante) muestran un enlace de vuelta («← Plantilla» / «← Cuadrantes»), un título genérico («Trabajador» / «Periodo») y sus propias pestañas. No hay tercer nivel.
  - **Contenido provisional**: todas las vistas muestran el mismo marcador reutilizable «En progreso».
  - **Móvil**: por debajo de 768 px el menú se abre como panel superpuesto desde un botón ☰ y se cierra al navegar; las pestañas se desplazan en horizontal.
  - **Portada actual**: el nombre, el entorno y el estado del API se mueven tal cual a una **página de estado en `/estado`**, con sesión, fuera de cualquier servicio y sin menú, para conservar la comprobación front → back tras un despliegue.
  - **Datos de visualización en el navegador**: cambia la regla. `localStorage` y `sessionStorage` pasan a estar permitidos para datos de visualización (el primero: menú plegado), pero solo dentro de un módulo de `lib/`; el lint sigue fallando si se usan directamente en cualquier otro fichero. Nunca tokens, datos personales ni datos de un Servicio.
  - **Dependencias nuevas** (justificadas en `design.md`): `lucide-react` para los iconos y tres primitivas de Radix UI (`@radix-ui/react-dropdown-menu`, `@radix-ui/react-dialog`, `@radix-ui/react-tooltip`), ya previstas en el stack de `front/AGENTS.md`.
  - Actualización de `front/AGENTS.md` y `front/README.md`.
- **docs/**
  - **ADR 0005** nuevo con la regla de los datos de visualización en el almacenamiento del navegador. El ADR 0004, aceptado, no se reescribe: solo recibe una nota que remite al 0005, como ya se hizo con #28.
  - `docs/architecture.md` (§8 y §8.1) y las guías `deploy-dev.md` y `local-dev.md`: el layout nuevo, el Servicio en la URL del front, el bloque de usuario en lugar de «Hola, <nombre>» y la comprobación del API en `/estado`.
- **arch/**
  - `arch/README.md`: la comprobación en el navegador del estado del API pasa a hacerse en `/estado`. Solo documentación; ningún recurso ni workflow cambia.

**No se modifica ningún contrato de `docs/contracts/`.** `GET /api/v1/me` sigue devolviendo solo `name`, `email` e `is_super_admin`. Los servicios del usuario necesitan contrato y back: se proponen como una issue aparte (ver «Fuera de alcance»).

### Decisiones y supuestos

Decididas por el humano al planificar:

1. La portada pasa a `/estado` (no se elimina ni se integra en el menú).
2. Iconos con `lucide-react`.
3. Las URLs empiezan por el UUID del Servicio, y el layout permite cambiar entre servicios a quien tiene acceso a varios (superadministrador o usuario con varios servicios).
4. Mientras no haya contrato, la lista de servicios es provisional: un único «Servicio de ejemplo».
5. Con varios servicios, `/` muestra la pantalla «Elige un servicio»; no se recuerda el último servicio usado.
6. `localStorage` y `sessionStorage` se permiten para datos de visualización, solo desde un módulo de `lib/`.
7. Las cuatro entradas del menú se identifican en código como `rosters`, `staff`, `equity` y `service`. Son identificadores de navegación, no entidades: **no se toca `docs/glossary.md`**. En specs y código se dice «entrada del menú» y «área», no «sección», para no chocar con «Sección de mañana» (`MorningSection`).

Supuestos menores (se pueden cambiar en la revisión):

- **Forma de la URL:** `/<uuid>/<área>/…`, sin prefijo. Las rutas fijas (`/login`, `/recuperar-contrasena`, `/estado`, `/catalogo-ui`) no pueden confundirse con un UUID.
- **Cambio de servicio:** se conserva el área y la pestaña (`/A/servicio/guardias` → `/B/servicio/guardias`); desde una ficha se va al área (`/A/plantilla/7/contrato` → `/B/plantilla`), porque el trabajador o el periodo no existen en el otro servicio.
- **Pantallas sin menú:** acceso, «Acceso no autorizado», comprobación de la sesión, «Elige un servicio», `/estado`, `/catalogo-ui` y «Página no encontrada» fuera de un servicio se muestran sin menú ni barra superior, con el logo de Turnix arriba. El menú solo existe dentro de un servicio, porque sus enlaces lo necesitan.
- **Sin servicios:** un usuario sin acceso a ningún servicio ve en `/` un aviso y «Cerrar sesión».
- **Móvil:** el bloque de usuario muestra solo las iniciales (p. ej. «AG»); el Servicio y el nombre completo se leen al abrir el menú y forman parte del nombre accesible del botón.
- **Fichas sin pestaña:** `/<uuid>/plantilla/:workerId` y `/<uuid>/cuadrantes/:periodId` llevan a su primera pestaña, igual que `equidad` y `servicio`.
- **Radix UI** para el menú del bloque, el panel móvil y los nombres de los iconos plegados, en lugar de controles hechos a mano.
- **Quién lo ve:** todo usuario con sesión ve esta navegación. Distinguir al Trabajador exige el rol en el contrato (fuera de alcance).

### Fuera de alcance

- **Servicios reales:** el contrato (`GET /api/v1/services` o equivalente), las tablas de servicios y pertenencias del back, sus tests de aislamiento y el alta de servicios. Es una issue nueva de contrato + back que el humano añade al proyecto; cuando exista, el front solo cambia el origen de la lista.
- El contenido real de cualquier área (cada una tendrá su tarea) y las listas desde las que se llega a una ficha.
- Recordar el último servicio usado y buscar dentro de la lista de servicios.
- La navegación del Trabajador en móvil (barra inferior con Mis turnos · Mi equidad · Peticiones): el contrato todavía no expone el rol.
- Cambios en `back/`, `solver/`, los workflows de `.github/`, Terraform o los contratos.
- Añadir «Plantilla» y «Equidad» al glosario: entrarán con la tarea que construya su contenido.

## Capabilities

### New Capabilities

- `web-navigation`: navegación de la aplicación web con sesión: Servicio en la URL, inicio y cambio de servicio, entradas del menú lateral y su estado plegado, barra superior, pestañas con URL, rutas y redirecciones, modo ficha, panel móvil y contenido provisional de las vistas.

### Modified Capabilities

- `web-app-shell`: el layout con cabecera y logo centrado se sustituye por el layout común con menú lateral y barra superior dentro de un servicio y por las pantallas sin menú fuera de él; la página inicial con nombre y entorno pasa a ser la página de estado en `/estado`; la accesibilidad se exige a la página inicial nueva.
- `web-auth`: el nombre del usuario se muestra en el bloque de la barra superior (sin «Hola,») y «Cerrar sesión» se ofrece en su menú y en «Elige un servicio»; tras iniciar sesión sin ruta pedida se llega al inicio según los servicios del usuario.
- `web-architecture`: `localStorage` y `sessionStorage` se permiten solo en el módulo de datos de visualización de `lib/`; «Volver al inicio» de la página no encontrada lleva al inicio nuevo.
- `web-api-status`: el estado del API se muestra en la página de estado (`/estado`) en lugar de en la página inicial.
- `web-ui-components`: se añade el marcador «En progreso» como componente base, visible en el catálogo.

## Impact

- **Carpetas afectadas:** `front/` (casi todo el cambio), `docs/` (ADR 0005, arquitectura y guías) y `arch/` (una línea de `arch/README.md`). `back/` y `solver/` no se tocan.
- **Código:** `front/src/app/` (rutas, ámbito de servicio, layouts, menú, barra superior, pestañas, menú del bloque; se retira `AppHeader`), `front/src/api/` (fuente provisional de servicios), `front/src/features/services/` (nueva: «Elige un servicio»), `front/src/features/home/` → `front/src/features/status/`, `front/src/components/` (`InProgress`), `front/src/lib/` (datos de visualización, iniciales), `front/src/features/ui-catalog/`, `front/src/i18n/es.json`, `front/src/test/`, `front/eslint.config.ts`, `front/tests/lint/forbidden.test.ts`, `front/tests/e2e/`.
- **Dependencias nuevas (front):** `lucide-react`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-dialog` y `@radix-ui/react-tooltip`. Ninguna trae scripts de instalación. Hay que vigilar el presupuesto de 250 kB gzip (hoy ≈125 kB).
- **Contratos:** ninguno. No se regenera el cliente de API.
- **Seguridad:** se relaja la prohibición del almacenamiento del navegador, acotada por el lint a un módulo; la sesión y los tokens siguen fuera del código propio.
- **Multi-tenant:** el front pasa a llevar el Servicio en la URL, lo que prepara las llamadas `/api/v1/services/{service_id}/…`. Este cambio no lee datos de ningún Servicio; ocultar un servicio en el front es solo UX y la autoridad sigue siendo el back. Detalle en `design.md` (D16).
- **Despliegue y operación:** las guías dejan de comprobar el API en la portada y lo hacen en `/estado`. Sin cambios en infraestructura ni en CI.
