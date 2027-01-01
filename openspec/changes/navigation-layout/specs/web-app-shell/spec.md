# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Página inicial con nombre y entorno`
- TO: `### Requirement: Página de estado con nombre y entorno`

## MODIFIED Requirements

### Requirement: Página de estado con nombre y entorno
La aplicación SHALL ofrecer en `/estado`, con sesión iniciada, fuera de cualquier servicio y sin entrada en el menú lateral, una página de estado que muestra el nombre `Turnix` como encabezado principal y el entorno en el que se ejecuta, tomado de la configuración pública `VITE_APP_ENV`.

#### Scenario: Entorno dev
- **GIVEN** la aplicación construida con `VITE_APP_ENV=dev`
- **WHEN** una persona con sesión iniciada abre `/estado`
- **THEN** ve un encabezado de nivel 1 con el texto `Turnix` y el texto `Entorno: dev`

#### Scenario: Entorno no configurado
- **GIVEN** la aplicación construida sin `VITE_APP_ENV`
- **WHEN** una persona con sesión iniciada abre `/estado`
- **THEN** ve el texto `Entorno: local`

#### Scenario: Fuera del menú lateral
- **WHEN** una persona con sesión iniciada abre `/estado`
- **THEN** ve la página sin menú lateral ni barra superior, y ningún menú de la aplicación tiene una entrada que lleve a `/estado`

#### Scenario: Página de estado sin sesión
- **GIVEN** una persona sin sesión
- **WHEN** abre `/estado`
- **THEN** ve la pantalla de inicio de sesión y, tras entrar, llega a `/estado`

### Requirement: Accesibilidad de la página inicial
La página inicial (los Cuadrantes del servicio, o «Elige un servicio» cuando el usuario tiene varios) y la página de estado SHALL cumplir WCAG 2.1 AA sin violaciones detectables por axe en anchura móvil (375 px) y escritorio (1280 px).

#### Scenario: Sin violaciones en móvil y escritorio
- **WHEN** se analizan la página inicial y `/estado` con axe a 375 px y a 1280 px
- **THEN** no se reporta ninguna violación

## ADDED Requirements

### Requirement: Layout común con menú lateral y barra superior
Dentro de un servicio, todas las páginas SHALL mostrarse en un layout común formado por el menú lateral, la barra superior y una única región principal (`main`) con el contenido de la ruta activa. Su navegación se detalla en `web-navigation`.

#### Scenario: Layout dentro de un servicio
- **GIVEN** una persona con sesión y acceso a un solo servicio
- **WHEN** abre `/` a 1280 px
- **THEN** ve el menú lateral a la izquierda, la barra superior arriba y el contenido de Cuadrantes en la región principal

#### Scenario: Una sola región principal
- **WHEN** se carga cualquier página, con o sin sesión
- **THEN** hay exactamente un elemento `main` y, como mucho, un `banner`

### Requirement: Pantallas sin menú
Las pantallas que no pertenecen a un servicio —acceso, comprobación de la sesión, «Acceso no autorizado», elección de servicio, `/estado`, `/catalogo-ui` y «Página no encontrada» fuera de un servicio— SHALL mostrarse sin menú lateral ni barra superior, con el logo de Turnix sobre su contenido y una única región principal (`main`).

#### Scenario: Pantallas de acceso sin menú
- **GIVEN** una persona sin sesión
- **WHEN** abre `/login` o `/recuperar-contrasena`
- **THEN** no hay menú lateral ni barra superior, y ve el logo de Turnix, con nombre accesible «Turnix», sobre el formulario

#### Scenario: Acceso no autorizado sin menú
- **GIVEN** una persona con sesión cuyo `GET /api/v1/me` responde `403`
- **WHEN** abre cualquier ruta protegida, dentro o fuera de un servicio
- **THEN** ve «Acceso no autorizado» con el logo de Turnix, sin menú lateral ni barra superior

#### Scenario: Comprobación de la sesión sin menú
- **GIVEN** una persona que recarga la página y Firebase aún no ha resuelto si hay sesión
- **WHEN** se carga la aplicación
- **THEN** ve el indicador de carga sin menú lateral ni barra superior

#### Scenario: Páginas con sesión fuera de un servicio
- **GIVEN** una persona con sesión iniciada
- **WHEN** abre `/estado`, `/catalogo-ui` o `/cualquier/ruta`
- **THEN** ve el contenido de esa página sin menú lateral ni barra superior, con el logo de Turnix arriba como enlace a `/`

#### Scenario: Pantallas sin menú accesibles
- **WHEN** se analizan `/estado`, «Elige un servicio» y «Página no encontrada» con axe a 375 px y a 1280 px
- **THEN** no se reporta ninguna violación

## REMOVED Requirements

### Requirement: Layout con cabecera y logo centrado
**Reason**: La cabecera estrecha con el logo centrado desaparece. La sustituye el layout común con menú lateral y barra superior: el logo pasa a la cabecera del menú lateral y a la parte superior de las pantallas sin menú.
**Migration**: Lo que garantizaba este requisito lo cubren ahora «Layout común con menú lateral y barra superior» (una sola región principal), «Pantallas sin menú» y, en `web-navigation`, «Logo en la cabecera del menú» (el logo enlaza al inicio del servicio) y «Barra superior con el título del área» (la barra sigue visible al desplazar).
