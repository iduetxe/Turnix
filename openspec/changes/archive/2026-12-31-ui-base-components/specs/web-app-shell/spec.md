# web-app-shell (delta)

## ADDED Requirements

### Requirement: Layout con cabecera y logo centrado
Todas las páginas SHALL mostrarse dentro de un layout común con una cabecera estrecha (56 px de alto), fija en la parte superior al desplazarse, que muestra el logo de Turnix centrado horizontalmente en móvil y en escritorio. El logo MUST tener el nombre accesible «Turnix» y enlazar a la portada. El contenido de la ruta activa MUST mostrarse en una única región principal (`main`) bajo la cabecera.

#### Scenario: Cabecera en la portada
- **WHEN** una persona abre la página inicial a 375 px o a 1280 px
- **THEN** ve una cabecera (`banner`) con el logo de Turnix centrado horizontalmente y el contenido de la portada debajo

#### Scenario: Logo enlaza a la portada
- **GIVEN** una persona en una ruta inexistente que muestra «Página no encontrada»
- **WHEN** pulsa el logo de la cabecera
- **THEN** navega a la página inicial

#### Scenario: Una sola región principal
- **WHEN** se carga cualquier página
- **THEN** hay exactamente un elemento `main` y un único `banner`

#### Scenario: Cabecera fija al desplazar
- **GIVEN** una página con contenido más alto que la ventana
- **WHEN** una persona se desplaza hacia abajo
- **THEN** la cabecera sigue visible en la parte superior

#### Scenario: Layout accesible
- **WHEN** se analizan la página inicial y «Página no encontrada» con axe a 375 px y a 1280 px
- **THEN** no se reporta ninguna violación

### Requirement: Favicon de Turnix
La aplicación SHALL declarar el favicon de Turnix en el documento y servirlo como un recurso estático.

#### Scenario: Favicon declarado y servido
- **WHEN** se carga cualquier página
- **THEN** el documento tiene un `link rel="icon"` que apunta a `/favicon.svg` y esa URL responde 200 con tipo `image/svg+xml`
