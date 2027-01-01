# web-app-shell Specification

## Purpose

Esqueleto de la aplicación web de Turnix: página inicial, idioma, accesibilidad y configuración pública sobre los que se construirán las funcionalidades del PRD.

## Requirements

### Requirement: Página inicial con nombre y entorno
La aplicación SHALL mostrar en su página inicial el nombre `Turnix` como encabezado principal y el entorno en el que se ejecuta, tomado de la configuración pública `VITE_APP_ENV`.

#### Scenario: Entorno dev
- **GIVEN** la aplicación construida con `VITE_APP_ENV=dev`
- **WHEN** una persona abre la página inicial
- **THEN** ve un encabezado de nivel 1 con el texto `Turnix` y el texto `Entorno: dev`

#### Scenario: Entorno no configurado
- **GIVEN** la aplicación construida sin `VITE_APP_ENV`
- **WHEN** una persona abre la página inicial
- **THEN** ve el texto `Entorno: local`

### Requirement: Textos en español desde i18n
Todo texto visible SHALL estar en español y provenir de los ficheros de i18n, nunca escrito literalmente en los componentes. El documento MUST declarar `lang="es"`.

#### Scenario: Idioma del documento
- **WHEN** se carga la página inicial
- **THEN** el elemento `html` tiene `lang="es"` y el título del documento contiene `Turnix`

### Requirement: Accesibilidad de la página inicial
La página inicial SHALL cumplir WCAG 2.1 AA sin violaciones detectables por axe en anchura móvil (375 px) y escritorio (1280 px).

#### Scenario: Sin violaciones en móvil y escritorio
- **WHEN** se analiza la página inicial con axe a 375 px y a 1280 px
- **THEN** no se reporta ninguna violación

### Requirement: Solo configuración pública
La configuración de la aplicación MUST limitarse a variables `VITE_*` con valores públicos; el bundle publicado MUST NOT contener secretos.

#### Scenario: Variables de ejemplo
- **WHEN** se revisa la configuración versionada de `front/`
- **THEN** solo existe un `.env.example` con variables `VITE_*` de valores ficticios y ningún `.env` con valores reales está versionado

### Requirement: Calidad del front
`front/` SHALL pasar `lint`, `typecheck`, `test` (Vitest), `test:e2e` (Playwright) y `build` en verde.

#### Scenario: Verificación en verde
- **WHEN** se ejecutan los comandos de verificación de `front/AGENTS.md`
- **THEN** todos terminan con éxito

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
