# Spec Delta

## Purpose

Navegación de la aplicación web con sesión iniciada: el Servicio sobre el que se trabaja en la URL, el cambio entre servicios, el menú lateral con las áreas, la barra superior, las pestañas con URL propia y el modo ficha, de modo que cada funcionalidad del PRD tenga un sitio fijo del que colgar y se llegue a ella en dos niveles como máximo.

## ADDED Requirements

### Requirement: Servicio en la URL
Toda ruta de trabajo sobre un Servicio SHALL empezar por el UUID de ese servicio (`/<uuid>/…`), y los enlaces del menú, de las pestañas y de las fichas MUST conservarlo. `/<uuid>` MUST llevar a los Cuadrantes de ese servicio. En esta especificación, `S1` abrevia `11111111-1111-4111-8111-111111111111` («Pediatría») y `S2`, `22222222-2222-4222-8222-222222222222` («Urgencias»), dos servicios ficticios.

#### Scenario: Ruta con servicio
- **GIVEN** una persona con sesión y acceso a Pediatría (`S1`)
- **WHEN** abre `/S1/cuadrantes`
- **THEN** ve el área Cuadrantes de Pediatría, y la barra superior muestra «Pediatría»

#### Scenario: Servicio sin área
- **GIVEN** una persona con acceso a `S1`
- **WHEN** abre `/S1`
- **THEN** la URL pasa a `/S1/cuadrantes`

#### Scenario: Los enlaces conservan el servicio
- **GIVEN** una persona en `/S1/cuadrantes`
- **WHEN** pulsa «Plantilla» en el menú
- **THEN** la URL pasa a `/S1/plantilla`

#### Scenario: Enlace directo a un servicio
- **GIVEN** una persona sin sesión con acceso a `S1` y a `S2`
- **WHEN** abre `/S2/servicio/guardias` e inicia sesión
- **THEN** llega a `/S2/servicio/guardias` y la barra superior muestra «Urgencias»

### Requirement: Servicio sin acceso o inexistente
Cuando el primer tramo de la URL no es el UUID de un servicio al que el usuario tiene acceso, la aplicación SHALL mostrar «Página no encontrada», sin menú lateral ni barra superior y sin revelar si ese servicio existe.

#### Scenario: Servicio al que no tiene acceso
- **GIVEN** una persona con acceso solo a `S1`
- **WHEN** abre `/S2/cuadrantes`
- **THEN** ve «Página no encontrada», sin menú lateral, y en ningún sitio aparece «Urgencias»

#### Scenario: Primer tramo que no es un servicio
- **GIVEN** una persona con acceso a `S1`
- **WHEN** abre `/cualquier/ruta` o `/cuadrantes`
- **THEN** ve «Página no encontrada», sin menú lateral

#### Scenario: Comprobación de los servicios en curso
- **GIVEN** que la lista de servicios del usuario aún no se ha resuelto
- **WHEN** una persona abre `/S1/cuadrantes`
- **THEN** ve un indicador de carga y no se muestra ni el menú ni «Página no encontrada» hasta saberlo

### Requirement: Inicio según los servicios del usuario
La ruta `/` SHALL llevar a los Cuadrantes del servicio del usuario cuando tiene acceso a uno solo. Con acceso a varios, MUST mostrar la pantalla «Elige un servicio» con la lista de sus servicios; sin acceso a ninguno, un aviso en lenguaje claro. Esta pantalla no tiene menú lateral y MUST ofrecer «Cerrar sesión».

#### Scenario: Un solo servicio
- **GIVEN** una persona con acceso solo a `S1`
- **WHEN** abre `/`
- **THEN** la URL pasa a `/S1/cuadrantes`

#### Scenario: Varios servicios
- **GIVEN** una persona con acceso a Pediatría (`S1`) y a Urgencias (`S2`)
- **WHEN** abre `/`
- **THEN** sigue en `/` y ve el encabezado de nivel 1 «Elige un servicio» con los enlaces «Pediatría» y «Urgencias», sin menú lateral

#### Scenario: Elegir un servicio
- **GIVEN** la pantalla «Elige un servicio» con Pediatría y Urgencias
- **WHEN** pulsa «Urgencias»
- **THEN** llega a `/S2/cuadrantes`

#### Scenario: Sin servicios
- **GIVEN** una persona con sesión sin acceso a ningún servicio
- **WHEN** abre `/`
- **THEN** ve el aviso «Todavía no tienes acceso a ningún servicio. Contacta con tu administrador.» y la opción «Cerrar sesión»

#### Scenario: Cerrar sesión desde la elección de servicio
- **GIVEN** la pantalla «Elige un servicio»
- **WHEN** pulsa «Cerrar sesión»
- **THEN** se cierra la sesión y ve el inicio de sesión

### Requirement: Lista provisional de servicios
Mientras el contrato del back no exponga los servicios del usuario, la aplicación SHALL tratar a todo usuario con sesión como si tuviera acceso a un único servicio ficticio, «Servicio de ejemplo», con el UUID fijo `00000000-0000-4000-8000-000000000001`. La aplicación MUST NOT pedir al back datos de ese servicio.

#### Scenario: Inicio con el servicio de ejemplo
- **GIVEN** una persona con sesión iniciada
- **WHEN** abre `/`
- **THEN** la URL pasa a `/00000000-0000-4000-8000-000000000001/cuadrantes` y la barra superior muestra «Servicio de ejemplo»

#### Scenario: Otro UUID con la lista provisional
- **GIVEN** una persona con sesión iniciada
- **WHEN** abre `/11111111-1111-4111-8111-111111111111/cuadrantes`
- **THEN** ve «Página no encontrada»

### Requirement: Cambio de servicio desde la barra superior
Un usuario con acceso a varios servicios SHALL poder cambiar de servicio desde el menú del bloque de la barra superior, que lista sus servicios con el actual marcado. Al elegir otro, la aplicación MUST ir a la misma área y pestaña del servicio elegido; desde una ficha, al área de la ficha. Con acceso a un solo servicio, el menú MUST NOT ofrecer el cambio.

#### Scenario: Lista de servicios
- **GIVEN** una persona con acceso a Pediatría (`S1`) y a Urgencias (`S2`) en `/S1/cuadrantes`
- **WHEN** abre el menú del bloque de la barra superior
- **THEN** ve el grupo «Cambiar de servicio» con «Pediatría», marcado como actual, y «Urgencias»

#### Scenario: Cambiar conservando área y pestaña
- **GIVEN** una persona con acceso a `S1` y a `S2` en `/S1/servicio/guardias`
- **WHEN** elige «Urgencias» en el menú
- **THEN** llega a `/S2/servicio/guardias` y la barra superior muestra «Urgencias»

#### Scenario: Cambiar desde una ficha
- **GIVEN** una persona con acceso a `S1` y a `S2` en `/S1/plantilla/7/contrato`
- **WHEN** elige «Urgencias» en el menú
- **THEN** llega a `/S2/plantilla`, sin ficha abierta

#### Scenario: Un solo servicio
- **GIVEN** una persona con acceso solo a `S1`
- **WHEN** abre el menú del bloque de la barra superior
- **THEN** no hay grupo «Cambiar de servicio»

#### Scenario: Muchos servicios
- **GIVEN** una persona superadministradora con acceso a treinta servicios
- **WHEN** abre el menú del bloque de la barra superior
- **THEN** la lista de servicios se desplaza dentro del menú y «Cerrar sesión» sigue visible

### Requirement: Menú lateral con las áreas de la aplicación
Dentro de un servicio, la aplicación SHALL mostrar un menú lateral con cuatro entradas, cada una con icono y texto y en este orden: Cuadrantes, Plantilla, Equidad y Servicio. Cada entrada MUST navegar a su área del servicio actual, y la entrada del área en la que se está MUST quedar marcada como activa, también en cualquiera de sus pestañas y con una ficha abierta.

#### Scenario: Cuatro entradas en orden
- **GIVEN** una persona con acceso a `S1` a 1280 px
- **WHEN** abre `/S1/cuadrantes`
- **THEN** el menú lateral muestra, con icono y texto y en este orden, los enlaces «Cuadrantes», «Plantilla», «Equidad» y «Servicio»

#### Scenario: Navegar a un área
- **GIVEN** una persona en `/S1/cuadrantes`
- **WHEN** pulsa «Plantilla» en el menú
- **THEN** la URL pasa a `/S1/plantilla`, la barra superior muestra el título «Plantilla», la entrada «Plantilla» queda marcada como activa y «Cuadrantes» deja de estarlo

#### Scenario: Entrada activa en una pestaña
- **WHEN** una persona abre `/S1/servicio/guardias`
- **THEN** solo la entrada «Servicio» está marcada como activa (`aria-current="page"`)

#### Scenario: Entrada activa con una ficha abierta
- **WHEN** una persona abre `/S1/plantilla/7/contrato`
- **THEN** solo la entrada «Plantilla» está marcada como activa

#### Scenario: Ruta inexistente dentro de un servicio
- **WHEN** una persona con acceso a `S1` abre `/S1/otra-cosa`
- **THEN** ve «Página no encontrada» dentro del layout, con las cuatro entradas del menú y ninguna marcada como activa

### Requirement: Logo en la cabecera del menú
El menú lateral SHALL mostrar en su cabecera el logo de Turnix —símbolo y nombre con el menú desplegado; solo el símbolo con el menú plegado— con el nombre accesible «Turnix», como enlace a los Cuadrantes del servicio actual.

#### Scenario: Logo con el menú desplegado
- **GIVEN** el menú desplegado a 1280 px
- **WHEN** una persona mira la cabecera del menú
- **THEN** ve el símbolo y el nombre de Turnix en un enlace con nombre accesible «Turnix»

#### Scenario: Logo con el menú plegado
- **GIVEN** el menú plegado a 1280 px
- **WHEN** una persona mira la cabecera del menú
- **THEN** ve solo el símbolo, y el enlace conserva el nombre accesible «Turnix»

#### Scenario: El logo lleva al inicio del servicio
- **GIVEN** una persona en `/S1/servicio/calendario`
- **WHEN** pulsa el logo
- **THEN** llega a `/S1/cuadrantes`

### Requirement: Menú lateral plegable
El menú lateral SHALL poder plegarse y desplegarse con un botón. Plegado MUST mostrar solo los iconos, cada uno con su nombre accesible y con el nombre visible al pasar el ratón o al recibir el foco, y MUST seguir siendo utilizable solo con teclado.

#### Scenario: Plegar el menú
- **GIVEN** el menú desplegado a 1280 px
- **WHEN** una persona pulsa «Plegar menú»
- **THEN** el menú muestra solo los iconos, el botón pasa a llamarse «Desplegar menú» y el contenido ocupa el espacio liberado

#### Scenario: Desplegar el menú
- **GIVEN** el menú plegado
- **WHEN** una persona pulsa «Desplegar menú»
- **THEN** el menú vuelve a mostrar icono y texto en cada entrada

#### Scenario: Nombre de la entrada con el menú plegado
- **GIVEN** el menú plegado
- **WHEN** una persona lleva el foco o el ratón al icono de Equidad
- **THEN** se ve el texto «Equidad» junto al icono, y el enlace tiene el nombre accesible «Equidad»

#### Scenario: Uso con teclado con el menú plegado
- **GIVEN** el menú plegado y una persona en `/S1/cuadrantes`
- **WHEN** lleva el foco con el tabulador al icono de Servicio y pulsa Intro
- **THEN** llega a `/S1/servicio/perfiles`

### Requirement: Estado del menú recordado entre visitas
El menú lateral SHALL aparecer desplegado la primera vez y MUST conservar el último estado elegido (plegado o desplegado) entre visitas en el mismo navegador, sea cual sea el servicio. Si la preferencia guardada no se puede leer, el menú MUST aparecer desplegado sin mostrar ningún error.

#### Scenario: Primera visita
- **GIVEN** un navegador sin preferencias guardadas
- **WHEN** una persona inicia sesión a 1280 px
- **THEN** el menú aparece desplegado

#### Scenario: Plegado tras recargar
- **GIVEN** una persona que ha plegado el menú
- **WHEN** recarga la página
- **THEN** el menú sigue plegado

#### Scenario: Desplegado tras recargar
- **GIVEN** una persona que plegó el menú y lo ha vuelto a desplegar
- **WHEN** recarga la página
- **THEN** el menú sigue desplegado

#### Scenario: Plegado al cambiar de servicio
- **GIVEN** una persona con acceso a `S1` y a `S2` que ha plegado el menú en `/S1/cuadrantes`
- **WHEN** cambia a Urgencias
- **THEN** el menú sigue plegado en `/S2/cuadrantes`

#### Scenario: Preferencia ilegible
- **GIVEN** un navegador cuyo almacenamiento local no está disponible o contiene un valor que no es una preferencia válida
- **WHEN** una persona abre la aplicación a 1280 px
- **THEN** el menú aparece desplegado, se puede plegar y no se muestra ningún error

### Requirement: Barra superior con el título del área
Dentro de un servicio, la aplicación SHALL mostrar una barra superior que permanece visible al desplazarse y que muestra a la izquierda, como encabezado de nivel 1, el título del área en la que se está. En una ruta inexistente dentro de un servicio la barra MUST NOT mostrar título, de modo que cada página tenga un único encabezado de nivel 1.

#### Scenario: Título del área
- **WHEN** una persona abre `/S1/servicio/mananas`
- **THEN** la barra superior muestra el encabezado de nivel 1 «Servicio»

#### Scenario: Barra visible al desplazar
- **GIVEN** una vista cuyo contenido es más alto que la ventana
- **WHEN** una persona se desplaza hacia abajo
- **THEN** la barra superior sigue visible en la parte superior

#### Scenario: Ruta inexistente dentro de un servicio
- **WHEN** una persona abre `/S1/otra-cosa`
- **THEN** la barra superior no muestra título y la página tiene un único encabezado de nivel 1, «Página no encontrada»

### Requirement: Bloque del Servicio y del usuario en la barra superior
La barra superior SHALL mostrar a la derecha un bloque con el nombre del Servicio actual en la primera línea, destacado, y el nombre del usuario debajo; al pulsarlo MUST abrirse un menú. En pantallas estrechas el bloque MAY reducirse a las iniciales del usuario, con el Servicio y el nombre en su nombre accesible y dentro del menú.

#### Scenario: Bloque en escritorio
- **GIVEN** que `GET /api/v1/me` responde con `name` «Ana García»
- **WHEN** una persona abre `/S1/cuadrantes` a 1280 px
- **THEN** la barra superior muestra a la derecha «Pediatría» y, debajo, «Ana García»

#### Scenario: Bloque en móvil
- **GIVEN** que `GET /api/v1/me` responde con `name` «Ana García»
- **WHEN** una persona abre `/S1/cuadrantes` a 375 px
- **THEN** la barra superior muestra un botón con las iniciales «AG» cuyo nombre accesible contiene «Pediatría» y «Ana García»

#### Scenario: Abrir el menú del bloque
- **WHEN** una persona pulsa el bloque en `/S1/cuadrantes`
- **THEN** se abre un menú que muestra «Pediatría», «Ana García» y la opción «Cerrar sesión»

#### Scenario: Menú con teclado
- **GIVEN** el foco en el bloque
- **WHEN** una persona pulsa Intro y después Escape
- **THEN** el menú se abre con Intro, se cierra con Escape y el foco vuelve al bloque

### Requirement: Pestañas con URL propia
Las áreas Equidad y Servicio SHALL mostrar bajo la barra superior sus pestañas: Equidad, «Acumulado anual» y «Periodo actual»; Servicio, «Perfiles», «Mañanas», «Guardias» y «Calendario». Cada pestaña MUST tener su propia URL y quedar marcada cuando está activa. Cuadrantes y Plantilla no tienen pestañas de área. La navegación MUST NOT tener más de dos niveles: menú lateral y pestañas.

#### Scenario: Pestañas de Servicio
- **WHEN** una persona abre `/S1/servicio/perfiles`
- **THEN** ve las pestañas «Perfiles», «Mañanas», «Guardias» y «Calendario», con «Perfiles» marcada como activa

#### Scenario: Pestañas de Equidad
- **WHEN** una persona abre `/S1/equidad/anual`
- **THEN** ve las pestañas «Acumulado anual» y «Periodo actual», con «Acumulado anual» marcada como activa

#### Scenario: Cambiar de pestaña
- **GIVEN** una persona en `/S1/servicio/perfiles`
- **WHEN** pulsa la pestaña «Guardias»
- **THEN** la URL pasa a `/S1/servicio/guardias` y «Guardias» queda marcada como activa

#### Scenario: Botón atrás del navegador
- **GIVEN** una persona que ha pasado de `/S1/servicio/perfiles` a `/S1/servicio/guardias`
- **WHEN** pulsa el botón atrás del navegador
- **THEN** vuelve a `/S1/servicio/perfiles` con «Perfiles» marcada como activa

#### Scenario: Recarga
- **GIVEN** una persona en `/S1/equidad/periodo`
- **WHEN** recarga la página
- **THEN** sigue en `/S1/equidad/periodo` con «Periodo actual» marcada como activa

#### Scenario: Enlace directo
- **GIVEN** una persona con sesión iniciada y acceso a `S1`
- **WHEN** abre directamente `/S1/servicio/calendario`
- **THEN** ve el área Servicio con «Calendario» marcada como activa

#### Scenario: Área sin pestañas
- **WHEN** una persona abre `/S1/cuadrantes` o `/S1/plantilla`
- **THEN** no se muestra ninguna pestaña

### Requirement: Rutas de las áreas y redirecciones
Dentro de un servicio, la aplicación SHALL atender las rutas `cuadrantes`, `plantilla`, `equidad/anual`, `equidad/periodo`, `servicio/perfiles`, `servicio/mananas`, `servicio/guardias` y `servicio/calendario`. `equidad` y `servicio` MUST llevar a su primera pestaña. Una ruta que no existe dentro de un área MUST mostrar «Página no encontrada».

#### Scenario: Primera pestaña de Equidad
- **WHEN** una persona abre `/S1/equidad`
- **THEN** la URL pasa a `/S1/equidad/anual`

#### Scenario: Primera pestaña de Servicio
- **WHEN** una persona abre `/S1/servicio`
- **THEN** la URL pasa a `/S1/servicio/perfiles`

#### Scenario: La redirección no rompe el botón atrás
- **GIVEN** una persona en `/S1/cuadrantes` que pulsa «Servicio» en el menú y llega a `/S1/servicio/perfiles`
- **WHEN** pulsa el botón atrás del navegador
- **THEN** vuelve a `/S1/cuadrantes`

#### Scenario: Pestaña que no existe
- **WHEN** una persona abre `/S1/servicio/turnos`
- **THEN** ve «Página no encontrada» dentro del layout

### Requirement: Modo ficha de trabajador y de periodo
Las rutas de un trabajador (`plantilla/:workerId/datos`, `/contrato`, `/actividades`, `/equidad`) y de un periodo (`cuadrantes/:periodId/peticiones`, `/cuadrante`) SHALL mostrarse en modo ficha: un enlace de vuelta al área, un título genérico («Trabajador» o «Periodo») y las pestañas de la ficha en lugar de las del área, sin añadir un tercer nivel. Una ficha abierta sin pestaña MUST llevar a su primera pestaña.

#### Scenario: Ficha de trabajador
- **WHEN** una persona abre `/S1/plantilla/7/contrato`
- **THEN** la barra superior muestra el enlace «← Plantilla» y el título «Trabajador», y las pestañas son «Datos y perfiles», «Contrato y cuotas», «Actividades fijas» y «Equidad», con «Contrato y cuotas» marcada como activa

#### Scenario: Ficha de periodo
- **WHEN** una persona abre `/S1/cuadrantes/12/cuadrante`
- **THEN** la barra superior muestra el enlace «← Cuadrantes» y el título «Periodo», y las pestañas son «Peticiones» y «Cuadrante», con «Cuadrante» marcada como activa

#### Scenario: Volver al área
- **GIVEN** una persona en `/S1/plantilla/7/contrato`
- **WHEN** pulsa «← Plantilla»
- **THEN** llega a `/S1/plantilla`, el título vuelve a ser «Plantilla» y no hay pestañas

#### Scenario: Cambiar de pestaña dentro de la ficha
- **GIVEN** una persona en `/S1/plantilla/7/datos`
- **WHEN** pulsa la pestaña «Actividades fijas»
- **THEN** la URL pasa a `/S1/plantilla/7/actividades`, del mismo trabajador y del mismo servicio

#### Scenario: Ficha sin pestaña
- **WHEN** una persona abre `/S1/plantilla/7` o `/S1/cuadrantes/12`
- **THEN** la URL pasa a `/S1/plantilla/7/datos` o a `/S1/cuadrantes/12/peticiones`

#### Scenario: Pestaña de ficha que no existe
- **WHEN** una persona abre `/S1/plantilla/7/nominas`
- **THEN** ve «Página no encontrada» dentro del layout

### Requirement: Contenido provisional «En progreso»
Todas las vistas de las áreas y de las fichas SHALL mostrar un mismo marcador «En progreso», con icono y texto, mientras no exista su contenido real.

#### Scenario: Vistas de las áreas
- **WHEN** una persona abre, dentro de `/S1`, `cuadrantes`, `plantilla`, `equidad/anual`, `equidad/periodo`, `servicio/perfiles`, `servicio/mananas`, `servicio/guardias` o `servicio/calendario`
- **THEN** el contenido de la vista es el marcador «En progreso»

#### Scenario: Vistas de las fichas
- **WHEN** una persona abre, dentro de `/S1`, `plantilla/7/datos`, `plantilla/7/contrato`, `plantilla/7/actividades`, `plantilla/7/equidad`, `cuadrantes/12/peticiones` o `cuadrantes/12/cuadrante`
- **THEN** el contenido de la vista es el marcador «En progreso»

### Requirement: Menú como panel superpuesto en pantallas estrechas
Por debajo de 768 px de ancho, el menú lateral SHALL sustituirse por un botón «Abrir menú» en la barra superior que lo abre como panel superpuesto, con el logo y las cuatro entradas. El panel MUST cerrarse al navegar, al pulsar «Cerrar menú» o la tecla Escape, y devolver el foco al botón que lo abrió.

#### Scenario: Botón en lugar de menú fijo
- **WHEN** una persona abre `/S1/cuadrantes` a 375 px
- **THEN** no hay menú lateral fijo y la barra superior muestra el botón «Abrir menú»

#### Scenario: Abrir el panel
- **GIVEN** una persona en `/S1/cuadrantes` a 375 px
- **WHEN** pulsa «Abrir menú»
- **THEN** se abre un panel superpuesto con el logo y los enlaces «Cuadrantes», «Plantilla», «Equidad» y «Servicio», y el foco queda dentro del panel

#### Scenario: El panel se cierra al navegar
- **GIVEN** el panel abierto a 375 px en `/S1/cuadrantes`
- **WHEN** una persona pulsa «Equidad»
- **THEN** llega a `/S1/equidad/anual` y el panel queda cerrado

#### Scenario: Cerrar sin navegar
- **GIVEN** el panel abierto a 375 px
- **WHEN** una persona pulsa Escape o «Cerrar menú»
- **THEN** el panel se cierra, sigue en la misma página y el foco vuelve a «Abrir menú»

#### Scenario: Escritorio sin botón de panel
- **WHEN** una persona abre `/S1/cuadrantes` a 1280 px
- **THEN** ve el menú lateral fijo y no ve el botón «Abrir menú»

### Requirement: Pestañas desplazables en pantallas estrechas
Cuando las pestañas no caben en el ancho disponible, SHALL mostrarse en una sola línea que se desplaza en horizontal, sin que la página entera se desplace en horizontal.

#### Scenario: Pestañas de una ficha a 375 px
- **WHEN** una persona abre `/S1/plantilla/7/datos` a 375 px
- **THEN** las cuatro pestañas están en una sola línea, se puede desplazar hasta «Equidad» y pulsarla, y la página no tiene desplazamiento horizontal

### Requirement: Accesibilidad de la navegación
La navegación SHALL cumplir WCAG 2.1 AA sin violaciones detectables por axe a 375 px y a 1280 px. Dentro de un servicio, cada página MUST tener una única región principal (`main`) y una navegación principal con nombre; las pestañas MUST ser una navegación con un nombre distinto.

#### Scenario: Sin violaciones de axe
- **WHEN** se analizan con axe, dentro de un servicio, `cuadrantes`, `servicio/perfiles` y `plantilla/7/contrato` a 375 px y a 1280 px
- **THEN** no se reporta ninguna violación

#### Scenario: Sin violaciones con el menú plegado o abierto
- **WHEN** se analiza con axe `servicio/perfiles` a 1280 px con el menú plegado, a 375 px con el panel abierto y a 1280 px con el menú del bloque de usuario abierto
- **THEN** no se reporta ninguna violación

#### Scenario: Regiones con nombre en escritorio
- **WHEN** se carga `/S1/servicio/perfiles` a 1280 px
- **THEN** hay exactamente un `main`, una navegación con el nombre «Principal» y otra navegación con el nombre «Pestañas de Servicio»

#### Scenario: Navegación principal en móvil
- **GIVEN** una persona en `/S1/servicio/perfiles` a 375 px
- **WHEN** pulsa «Abrir menú»
- **THEN** el panel contiene la navegación con el nombre «Principal», y la página sigue teniendo un único `main`
