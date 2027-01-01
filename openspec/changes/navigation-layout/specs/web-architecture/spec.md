# Spec Delta

## MODIFIED Requirements

### Requirement: APIs y construcciones prohibidas
El código de producción de `front/src/` MUST NOT usar `console`, `dangerouslySetInnerHTML`, `export default` ni comentarios `@ts-ignore`. `localStorage` y `sessionStorage` solo MAY usarse en el módulo de datos de visualización de `lib/`, `fetch` solo en `api/`, los módulos de Firebase solo en `auth/` y `new Date`/`Date.now` solo en `lib/`. `pnpm lint` MUST fallar ante cada incumplimiento.

#### Scenario: Token guardado a mano
- **GIVEN** `features/home/HomePage.tsx` llama a `localStorage.setItem('token', value)`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de API prohibida, y el mensaje indica que los datos de visualización se guardan con el módulo de `lib/`

#### Scenario: Datos de visualización en su módulo
- **GIVEN** el módulo de datos de visualización de `lib/` lee y escribe con `localStorage` y con `sessionStorage`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** no se reporta ningún error de API prohibida para ese fichero

#### Scenario: Almacenamiento en otro fichero de lib
- **GIVEN** `lib/dates.ts` llama a `localStorage.getItem('zona')` o a `sessionStorage.getItem('zona')`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de API prohibida

#### Scenario: Almacenamiento directo en un componente
- **GIVEN** un componente de `app/` llama a `sessionStorage.setItem('menu', 'plegado')`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de API prohibida, y el mensaje indica que use el módulo de datos de visualización de `lib/`

#### Scenario: Traza en consola
- **GIVEN** un componente con `console.log(user)`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de `console`

#### Scenario: HTML sin escapar
- **GIVEN** un componente con `dangerouslySetInnerHTML`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de construcción prohibida

#### Scenario: Llamada HTTP fuera de la capa api
- **GIVEN** `features/home/useStatus.ts` llama a `fetch('/api/v1/ping')`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error que indica que las llamadas HTTP van por el cliente de `api/`

#### Scenario: Firebase fuera de auth
- **GIVEN** `features/home/HomePage.tsx` importa de `firebase/auth`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de importación restringida

#### Scenario: Fechas fuera de lib
- **GIVEN** `features/home/HomePage.tsx` contiene `new Date()`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error que indica que las fechas se manejan con las utilidades de `lib/`

#### Scenario: Exportación por defecto
- **GIVEN** `components/Button.tsx` contiene `export default function Button`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error de exportación por defecto

#### Scenario: Silenciar el compilador
- **GIVEN** un fichero con un comentario `// @ts-ignore`
- **WHEN** se ejecuta `pnpm lint`
- **THEN** termina con error

### Requirement: Página no encontrada
Una ruta de la aplicación que no existe SHALL mostrar una página «Página no encontrada», con un encabezado de nivel 1 y un enlace «Volver al inicio» que lleva a `/`, en español, desde i18n y sin violaciones de accesibilidad detectables por axe.

#### Scenario: Ruta desconocida
- **WHEN** una persona abre `/cualquier/ruta`
- **THEN** ve un encabezado de nivel 1 «Página no encontrada» y un enlace «Volver al inicio»

#### Scenario: Volver al inicio
- **GIVEN** una persona en la página no encontrada
- **WHEN** pulsa «Volver al inicio»
- **THEN** llega al inicio (`/`): los Cuadrantes de su servicio si tiene acceso a uno solo, o «Elige un servicio» si tiene varios

## ADDED Requirements

### Requirement: Datos de visualización en el navegador
El front MAY guardar datos de visualización en `localStorage` (lo que se recuerda entre visitas; el primero: menú lateral plegado o desplegado) y en `sessionStorage` (lo que solo dura la sesión de la pestaña), siempre a través de un único módulo. MUST NOT guardar tokens, datos personales ni datos de un Servicio, y MUST funcionar con los valores por defecto cuando el almacenamiento no está disponible o su contenido no es válido.

#### Scenario: Guardar y recuperar una preferencia
- **GIVEN** un navegador sin preferencias guardadas
- **WHEN** se guarda la preferencia «menú plegado» y después se leen las preferencias
- **THEN** la lectura devuelve «menú plegado»

#### Scenario: Valores por defecto
- **GIVEN** un navegador sin preferencias guardadas
- **WHEN** se leen las preferencias
- **THEN** la lectura devuelve «menú desplegado»

#### Scenario: Contenido no válido
- **GIVEN** que el almacenamiento contiene un texto que no es JSON, o un JSON con `"sidebarCollapsed": "sí"`
- **WHEN** se leen las preferencias
- **THEN** la lectura devuelve los valores por defecto y no se produce ningún error

#### Scenario: Almacenamiento no disponible
- **GIVEN** un navegador que rechaza leer o escribir en `localStorage`
- **WHEN** se leen o se guardan las preferencias
- **THEN** la lectura devuelve los valores por defecto, guardar no produce ningún error y la aplicación sigue funcionando

#### Scenario: Solo preferencias conocidas
- **GIVEN** que el almacenamiento contiene `{"sidebarCollapsed": true, "token": "abc"}`
- **WHEN** se leen las preferencias y se vuelven a guardar
- **THEN** la lectura devuelve solo «menú plegado» y lo guardado ya no contiene `token`
