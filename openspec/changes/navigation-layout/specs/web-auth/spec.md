# Spec Delta

## MODIFIED Requirements

### Requirement: Rutas protegidas
Todas las rutas de la aplicación salvo `/login` y la de recuperación de contraseña SHALL exigir una sesión iniciada. Sin sesión, la aplicación MUST llevar al inicio de sesión y, tras entrar, volver a la ruta que se había pedido.

#### Scenario: URL protegida sin sesión
- **GIVEN** una persona sin sesión
- **WHEN** abre `/catalogo-ui`, `/`, `/00000000-0000-4000-8000-000000000001/servicio/guardias` o `/cualquier/ruta`
- **THEN** ve la pantalla de inicio de sesión y no se muestra el contenido pedido

#### Scenario: Vuelta a la ruta pedida
- **GIVEN** una persona sin sesión que abrió `/catalogo-ui` y fue llevada al inicio de sesión
- **WHEN** inicia sesión correctamente
- **THEN** llega a `/catalogo-ui`

#### Scenario: Inicio de sesión sin ruta pedida
- **WHEN** una persona abre directamente `/login` e inicia sesión
- **THEN** llega al inicio (`/`): los Cuadrantes de su servicio si tiene acceso a uno solo, o «Elige un servicio» si tiene varios

#### Scenario: Pantalla de acceso con sesión iniciada
- **GIVEN** una persona con sesión iniciada
- **WHEN** abre `/login`
- **THEN** la aplicación la lleva al inicio (`/`): los Cuadrantes de su servicio o «Elige un servicio»

#### Scenario: Comprobación de la sesión al cargar
- **GIVEN** una persona que recarga la página y Firebase aún no ha resuelto si hay sesión
- **WHEN** se carga la aplicación
- **THEN** ve un indicador de carga y no se muestra ni el inicio de sesión ni el contenido protegido hasta saberlo

#### Scenario: Sesión conservada al recargar
- **GIVEN** una persona con sesión iniciada en `/catalogo-ui`
- **WHEN** recarga la página
- **THEN** sigue en `/catalogo-ui` sin volver a iniciar sesión

### Requirement: Nombre del usuario en la cabecera
Con una sesión iniciada, la aplicación SHALL obtener los datos del usuario de `GET /api/v1/me` y mostrar el `name` devuelto, dentro de un servicio, en el bloque de usuario de la barra superior, debajo del nombre del Servicio. En pantallas estrechas el bloque MAY mostrar solo las iniciales, con el nombre completo en su nombre accesible y dentro de su menú.

#### Scenario: Saludo tras iniciar sesión
- **GIVEN** que `GET /api/v1/me` responde `{"name": "Ana García", "email": "ana.garcia@example.com", "is_super_admin": true}`
- **WHEN** inicia sesión
- **THEN** a 1280 px la barra superior muestra «Ana García» debajo del nombre del Servicio y, a 375 px, las iniciales «AG» en un botón cuyo menú muestra «Ana García»

#### Scenario: Datos del usuario cargando
- **WHEN** `GET /api/v1/me` aún no ha respondido
- **THEN** la barra superior no muestra un nombre vacío ni de otro usuario, y el menú del bloque ya ofrece «Cerrar sesión»

#### Scenario: Error al obtener los datos del usuario
- **WHEN** `GET /api/v1/me` falla con `500` o por un error de red
- **THEN** ve un aviso de que no se han podido cargar sus datos con la opción de reintentar, dentro o fuera de un servicio; la sesión sigue abierta y el menú del bloque sigue ofreciendo «Cerrar sesión»

#### Scenario: Respuesta con forma inesperada
- **WHEN** `GET /api/v1/me` responde `200` con un cuerpo sin `name`
- **THEN** se trata como error al obtener los datos del usuario

### Requirement: Cierre de sesión
Con una sesión iniciada, el menú del bloque de usuario de la barra superior y la pantalla «Elige un servicio» SHALL ofrecer «Cerrar sesión», que cierra la sesión de Firebase, descarta los datos del usuario y del servidor guardados en memoria y lleva al inicio de sesión.

#### Scenario: Cerrar sesión
- **GIVEN** una persona con sesión iniciada que ve su nombre «Ana García» en la barra superior
- **WHEN** abre el menú del bloque de usuario y pulsa «Cerrar sesión»
- **THEN** ve el inicio de sesión, ya no se muestra su nombre y al abrir `/` vuelve al inicio de sesión

#### Scenario: Otro usuario tras cerrar sesión
- **GIVEN** que Ana García ha cerrado sesión
- **WHEN** Luis Pérez inicia sesión en el mismo navegador
- **THEN** la barra superior muestra «Luis Pérez» y nunca el nombre anterior

#### Scenario: Cerrar sesión sin datos del usuario
- **GIVEN** una sesión iniciada en la que `GET /api/v1/me` ha fallado con `500`
- **WHEN** abre el menú del bloque de usuario y pulsa «Cerrar sesión»
- **THEN** se cierra la sesión y ve el inicio de sesión
