# web-ui-components Specification

## Purpose

Base visual de la aplicación web de Turnix: colores oficiales de la guía de diseño, controles de formulario y botones reutilizables y accesibles, y un catálogo para revisarlos fuera de producción.

## Requirements

### Requirement: Paleta oficial de Turnix
La aplicación SHALL definir como tokens de diseño los colores oficiales de la guía «Catálogo UI & Pantone»: Azul Turnix `#E3EDF7`, Verde Menta `#D5EDE2`, Lavanda Suave `#E5E0F2`, Coral Claro `#FFE8DC`, Crema Cálido `#FFF8E7`, Gris Neutro `#F4F6F9` y Azul Abisal `#1E2D4A`, junto con sus tonos de borde y de texto. Los componentes y pantallas MUST usar estos tokens en lugar de colores sueltos.

#### Scenario: Tokens declarados
- **WHEN** se revisa el tema de estilos del front
- **THEN** existen tokens con los valores `#E3EDF7`, `#D5EDE2`, `#E5E0F2`, `#FFE8DC`, `#FFF8E7`, `#F4F6F9` y `#1E2D4A`

#### Scenario: Texto por defecto en Azul Abisal
- **WHEN** una persona abre cualquier página
- **THEN** el texto principal se muestra en Azul Abisal `#1E2D4A` sobre fondo blanco o Gris Neutro

### Requirement: Contraste accesible de la paleta
Cada combinación de texto sobre fondo definida por los tokens MUST tener un contraste mínimo de 4,5:1, y cada borde de control de formulario y el indicador de foco MUST tener un contraste mínimo de 3:1 frente al fondo adyacente (WCAG 2.1 AA, criterios 1.4.3 y 1.4.11).

#### Scenario: Texto sobre fondo claro
- **WHEN** se calcula el contraste de Azul Abisal `#1E2D4A` sobre Azul Turnix `#E3EDF7`
- **THEN** el resultado es mayor o igual que 4,5:1

#### Scenario: Combinación que no cumple
- **GIVEN** un par de tokens de texto y fondo con contraste 3,9:1
- **WHEN** se ejecutan los tests del front
- **THEN** el test de contraste falla nombrando el par que no cumple

### Requirement: Controles de formulario con etiqueta, ayuda y error
La aplicación SHALL ofrecer campo de texto, selector de opciones y área de texto con un mismo aspecto. Cada control MUST tener una etiqueta visible asociada; puede tener un texto de ayuda y un mensaje de error, ambos asociados al control para lectores de pantalla. Un control obligatorio MUST indicarlo con texto, no solo con color o símbolo.

#### Scenario: Etiqueta asociada
- **GIVEN** un campo de texto con etiqueta «Nombre del servicio»
- **WHEN** una persona usa un lector de pantalla o hace clic en la etiqueta
- **THEN** el campo se anuncia como «Nombre del servicio» y recibe el foco al pulsar la etiqueta

#### Scenario: Texto de ayuda
- **GIVEN** un selector con etiqueta «Temporada» y ayuda «Afecta a la dotación de fin de semana»
- **WHEN** el selector recibe el foco
- **THEN** su descripción accesible incluye «Afecta a la dotación de fin de semana»

#### Scenario: Campo con error
- **GIVEN** un área de texto con etiqueta «Motivo» y el error «Indica el motivo de la petición»
- **WHEN** se muestra el control
- **THEN** el control está marcado como inválido (`aria-invalid="true"`), su descripción accesible incluye el mensaje de error, el mensaje se ve en texto junto al control y el borde cambia al color de error

#### Scenario: Campo obligatorio
- **GIVEN** un campo de texto obligatorio con etiqueta «Correo electrónico»
- **WHEN** se muestra el control
- **THEN** la etiqueta incluye el texto «(obligatorio)» y el control tiene el atributo `required`

#### Scenario: Control deshabilitado
- **GIVEN** un selector deshabilitado
- **WHEN** una persona intenta interactuar con él con ratón o teclado
- **THEN** no recibe el foco, no cambia su valor y se muestra con aspecto atenuado

#### Scenario: Selector nativo en móvil
- **GIVEN** un selector con las opciones «Actividad normal» y «Baja actividad»
- **WHEN** una persona elige «Baja actividad» con el teclado o el selector del sistema
- **THEN** el valor del control pasa a ser el de «Baja actividad»

### Requirement: Botones con variantes
La aplicación SHALL ofrecer un botón con las variantes `primary`, `secondary`, `outline` y `danger` y los tamaños `sm` y `md`. Un botón MUST ser accesible por teclado, mostrar un indicador de foco visible y, por defecto, no enviar formularios (`type="button"`) salvo que se pida explícitamente.

#### Scenario: Activación con teclado
- **GIVEN** un botón «Generar cuadrante»
- **WHEN** una persona lo enfoca con Tab y pulsa Enter o Espacio
- **THEN** se ejecuta su acción y el foco es visible mientras está enfocado

#### Scenario: Tipo por defecto
- **GIVEN** un botón sin tipo explícito dentro de un formulario
- **WHEN** una persona lo pulsa
- **THEN** el formulario no se envía

#### Scenario: Botón de envío
- **GIVEN** un botón con tipo `submit` dentro de un formulario
- **WHEN** una persona lo pulsa
- **THEN** el formulario se envía

#### Scenario: Botón deshabilitado
- **GIVEN** un botón deshabilitado
- **WHEN** una persona lo pulsa
- **THEN** no se ejecuta su acción y se muestra con aspecto atenuado

### Requirement: Catálogo de componentes fuera de producción
Fuera de producción, la aplicación SHALL ofrecer en `/catalogo-ui` una página que muestra la paleta y todos los componentes base en todos sus estados, sin violaciones de accesibilidad detectables por axe a 375 px y a 1280 px. En producción (`VITE_APP_ENV=prod`) esa ruta MUST NOT existir.

#### Scenario: Catálogo en desarrollo
- **GIVEN** la aplicación construida con `VITE_APP_ENV=dev`
- **WHEN** una persona abre `/catalogo-ui`
- **THEN** ve la paleta, los controles de formulario en sus estados normal, con ayuda, con error, obligatorio y deshabilitado, y los botones en todas sus variantes y tamaños

#### Scenario: Catálogo accesible
- **WHEN** se analiza `/catalogo-ui` con axe a 375 px y a 1280 px
- **THEN** no se reporta ninguna violación

#### Scenario: Catálogo en producción
- **GIVEN** la aplicación construida con `VITE_APP_ENV=prod`
- **WHEN** una persona abre `/catalogo-ui`
- **THEN** ve «Página no encontrada»
