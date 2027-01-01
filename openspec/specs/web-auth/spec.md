# web-auth Specification

## Purpose

Gestionar la sesión del usuario en la aplicación web: iniciar sesión con Firebase Auth, proteger todas las vistas, enviar el ID token al back, reaccionar a sus 401 y 403 y mostrar quién ha entrado.

## Requirements

### Requirement: Inicio de sesión con email y contraseña
La aplicación SHALL ofrecer en `/login` un formulario con email y contraseña que inicia sesión en Firebase Auth. Los textos MUST estar en español y los errores MUST mostrarse junto al formulario sin revelar si la cuenta existe.

#### Scenario: Credenciales correctas
- **GIVEN** una cuenta `ana.garcia@example.com` en Firebase y en el back con nombre «Ana García»
- **WHEN** abre `/login`, escribe su email y su contraseña y pulsa «Iniciar sesión»
- **THEN** entra en la aplicación y ve la página inicial

#### Scenario: Credenciales incorrectas
- **WHEN** envía el formulario y Firebase responde que las credenciales no son válidas (contraseña errónea o cuenta inexistente)
- **THEN** sigue en `/login` y ve «El email o la contraseña no son correctos», con el mismo texto en ambos casos

#### Scenario: Campos vacíos o email mal formado
- **WHEN** envía el formulario con el email vacío o con `ana.garcia@` o con la contraseña vacía
- **THEN** no se llama a Firebase y el campo afectado queda marcado con `aria-invalid` y un mensaje de error asociado

#### Scenario: Demasiados intentos
- **WHEN** Firebase rechaza el inicio de sesión por exceso de intentos
- **THEN** ve un aviso que le pide esperar unos minutos antes de volver a intentarlo

#### Scenario: Sin conexión
- **WHEN** el inicio de sesión falla por un error de red
- **THEN** ve un aviso de que no se ha podido conectar y puede volver a intentarlo

#### Scenario: Envío en curso
- **WHEN** pulsa «Iniciar sesión» y Firebase aún no ha respondido
- **THEN** el botón queda deshabilitado e indica que está entrando, y no se envía dos veces

### Requirement: Sin opción de registro
La aplicación MUST NOT ofrecer ningún enlace, botón ni ruta para crear una cuenta: las cuentas las crea solo el back.

#### Scenario: Pantalla de acceso sin registro
- **WHEN** una persona abre `/login`
- **THEN** no hay ningún control ni enlace de registro o «crear cuenta», y la aplicación no llama nunca a la operación de alta de Firebase

### Requirement: Recuperación de contraseña
Desde `/login` SHALL poderse abrir «¿Has olvidado tu contraseña?», que pide el email y solicita a Firebase el correo de restablecimiento. La confirmación MUST ser la misma exista o no la cuenta.

#### Scenario: Solicitud enviada
- **WHEN** en «¿Has olvidado tu contraseña?» escribe `ana.garcia@example.com` y pulsa «Enviar enlace»
- **THEN** se solicita a Firebase el correo de restablecimiento para ese email y ve «Si existe una cuenta con ese email, recibirás un enlace para elegir una contraseña nueva», con un enlace para volver al inicio de sesión

#### Scenario: Cuenta inexistente
- **WHEN** solicita el enlace para `nadie@example.com` y Firebase responde que no existe la cuenta
- **THEN** ve exactamente la misma confirmación que en una solicitud correcta

#### Scenario: Email mal formado
- **WHEN** pulsa «Enviar enlace» con el email vacío o `ana.garcia@`
- **THEN** no se llama a Firebase y el campo queda marcado con `aria-invalid` y un mensaje de error asociado

#### Scenario: Error de red
- **WHEN** la solicitud falla por un error de red
- **THEN** ve un aviso de que no se ha podido conectar y puede volver a intentarlo

### Requirement: Rutas protegidas
Todas las rutas de la aplicación salvo `/login` y la de recuperación de contraseña SHALL exigir una sesión iniciada. Sin sesión, la aplicación MUST llevar al inicio de sesión y, tras entrar, volver a la ruta que se había pedido.

#### Scenario: URL protegida sin sesión
- **GIVEN** una persona sin sesión
- **WHEN** abre `/catalogo-ui`, `/` o `/cualquier/ruta`
- **THEN** ve la pantalla de inicio de sesión y no se muestra el contenido pedido

#### Scenario: Vuelta a la ruta pedida
- **GIVEN** una persona sin sesión que abrió `/catalogo-ui` y fue llevada al inicio de sesión
- **WHEN** inicia sesión correctamente
- **THEN** llega a `/catalogo-ui`

#### Scenario: Inicio de sesión sin ruta pedida
- **WHEN** una persona abre directamente `/login` e inicia sesión
- **THEN** llega a la página inicial `/`

#### Scenario: Pantalla de acceso con sesión iniciada
- **GIVEN** una persona con sesión iniciada
- **WHEN** abre `/login`
- **THEN** la aplicación la lleva a la página inicial

#### Scenario: Comprobación de la sesión al cargar
- **GIVEN** una persona que recarga la página y Firebase aún no ha resuelto si hay sesión
- **WHEN** se carga la aplicación
- **THEN** ve un indicador de carga y no se muestra ni el inicio de sesión ni el contenido protegido hasta saberlo

#### Scenario: Sesión conservada al recargar
- **GIVEN** una persona con sesión iniciada en `/catalogo-ui`
- **WHEN** recarga la página
- **THEN** sigue en `/catalogo-ui` sin volver a iniciar sesión

### Requirement: ID token en las llamadas al back
Con una sesión iniciada, cada llamada al back SHALL incluir la cabecera `Authorization: Bearer <ID token>` con el ID token vigente de Firebase. El token MUST NOT guardarse a mano en el almacenamiento del navegador ni registrarse.

#### Scenario: Llamada autenticada
- **GIVEN** una sesión iniciada cuyo ID token es `token-de-prueba`
- **WHEN** el front llama a `GET /api/v1/me`
- **THEN** la petición lleva `Authorization: Bearer token-de-prueba`

#### Scenario: Llamada sin sesión
- **GIVEN** que no hay sesión iniciada
- **WHEN** el front llama a un endpoint público como `GET /api/v1/ping`
- **THEN** la petición no lleva cabecera `Authorization`

### Requirement: Sesión caducada o rechazada (401)
Cuando el back responda `401` a cualquier llamada, la aplicación SHALL cerrar la sesión de Firebase, llevar al inicio de sesión con el aviso «Tu sesión ha caducado. Vuelve a iniciar sesión.» y, tras entrar, volver a la ruta en la que estaba.

#### Scenario: 401 en GET /me
- **GIVEN** una sesión iniciada en `/catalogo-ui`
- **WHEN** `GET /api/v1/me` responde `401`
- **THEN** se cierra la sesión, ve el inicio de sesión con el aviso de sesión caducada y, al volver a entrar, llega a `/catalogo-ui`

### Requirement: Acceso no autorizado (403)
Cuando el back responda `403` a cualquier llamada, la aplicación SHALL mostrar «Acceso no autorizado» con una explicación en lenguaje claro y la opción «Cerrar sesión», sin mostrar el contenido protegido.

#### Scenario: Usuario de Firebase que no existe en el back
- **GIVEN** una cuenta de Firebase `externo@example.com` sin fila en la base de datos del back
- **WHEN** inicia sesión y `GET /api/v1/me` responde `403`
- **THEN** ve «Acceso no autorizado» con la indicación de contactar con su administrador y la opción «Cerrar sesión», y no ve la página inicial

#### Scenario: Cerrar sesión desde acceso no autorizado
- **GIVEN** la pantalla «Acceso no autorizado»
- **WHEN** pulsa «Cerrar sesión»
- **THEN** se cierra la sesión y ve el inicio de sesión

### Requirement: Nombre del usuario en la cabecera
Con una sesión iniciada, la aplicación SHALL obtener los datos del usuario de `GET /api/v1/me` y mostrar en la cabecera «Hola, <nombre>» con el `name` devuelto, en móvil y escritorio y sin desplazar el logo del centro.

#### Scenario: Saludo tras iniciar sesión
- **GIVEN** que `GET /api/v1/me` responde `{"name": "Ana García", "email": "ana.garcia@example.com", "is_super_admin": true}`
- **WHEN** inicia sesión
- **THEN** la cabecera muestra «Hola, Ana García» a 375 px y a 1280 px

#### Scenario: Datos del usuario cargando
- **WHEN** `GET /api/v1/me` aún no ha respondido
- **THEN** la cabecera no muestra un nombre vacío ni de otro usuario

#### Scenario: Error al obtener los datos del usuario
- **WHEN** `GET /api/v1/me` falla con `500` o por un error de red
- **THEN** ve un aviso de que no se han podido cargar sus datos con la opción de reintentar, y la sesión sigue abierta

#### Scenario: Respuesta con forma inesperada
- **WHEN** `GET /api/v1/me` responde `200` con un cuerpo sin `name`
- **THEN** se trata como error al obtener los datos del usuario

### Requirement: Cierre de sesión
Con una sesión iniciada, la cabecera SHALL ofrecer «Cerrar sesión», que cierra la sesión de Firebase, descarta los datos del usuario y del servidor guardados en memoria y lleva al inicio de sesión.

#### Scenario: Cerrar sesión
- **GIVEN** una persona con sesión iniciada que ve «Hola, Ana García»
- **WHEN** pulsa «Cerrar sesión»
- **THEN** ve el inicio de sesión, la cabecera ya no muestra su nombre y al abrir `/` vuelve al inicio de sesión

#### Scenario: Otro usuario tras cerrar sesión
- **GIVEN** que Ana García ha cerrado sesión
- **WHEN** Luis Pérez inicia sesión en el mismo navegador
- **THEN** la cabecera muestra «Hola, Luis Pérez» y nunca el nombre anterior

### Requirement: Accesibilidad de las pantallas de acceso
Las pantallas de inicio de sesión, recuperación de contraseña y acceso no autorizado SHALL cumplir WCAG 2.1 AA, ser utilizables solo con teclado y anunciar los errores a los lectores de pantalla.

#### Scenario: Sin violaciones de axe
- **WHEN** se analizan con axe `/login`, la recuperación de contraseña, «Acceso no autorizado» y la página inicial con sesión a 375 px y a 1280 px
- **THEN** no se reporta ninguna violación

#### Scenario: Error anunciado
- **WHEN** el inicio de sesión falla por credenciales incorrectas
- **THEN** el mensaje de error está en una región con `role="alert"`

### Requirement: Configuración de Firebase pública y sin secretos
La configuración de Firebase del front SHALL leerse de variables públicas `VITE_FIREBASE_*`. Si se define `VITE_FIREBASE_AUTH_EMULATOR_URL`, la aplicación MUST conectarse al emulador de Firebase Auth en esa URL en lugar de a Firebase.

#### Scenario: Configuración de ejemplo
- **WHEN** se revisa `front/.env.example`
- **THEN** declara `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` y `VITE_FIREBASE_AUTH_EMULATOR_URL` con valores ficticios o vacíos y explica cada una

#### Scenario: Desarrollo con el emulador
- **GIVEN** `VITE_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099`
- **WHEN** se arranca la aplicación con `pnpm dev`
- **THEN** el inicio de sesión se hace contra el emulador en `http://127.0.0.1:9099`

#### Scenario: Configuración ausente
- **GIVEN** un build sin `VITE_FIREBASE_API_KEY` ni emulador configurado
- **WHEN** se abre la aplicación
- **THEN** ve un aviso en español de que la aplicación no está configurada, en lugar de una pantalla en blanco

### Requirement: Pruebas sin Firebase ni back reales
Los tests unitarios SHALL sustituir Firebase por un doble y los e2e SHALL simular Firebase Auth y el back interceptando sus peticiones; ningún test MUST llamar a Firebase ni a un entorno real.

#### Scenario: Petición real a Firebase en un e2e
- **WHEN** un e2e provoca una petición a un dominio de Firebase Auth o del back que no está simulada
- **THEN** el test falla
