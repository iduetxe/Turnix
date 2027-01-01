# Spec Delta

## ADDED Requirements

### Requirement: Marcador de contenido en progreso
La aplicación SHALL ofrecer un componente base reutilizable que marca una vista cuyo contenido todavía no existe: un icono decorativo, el texto «En progreso» y una frase que explica que la pantalla está en construcción. El componente MUST mostrarse en el catálogo de componentes.

#### Scenario: Contenido del marcador
- **WHEN** se muestra el marcador
- **THEN** se ve el texto «En progreso» y la frase «Estamos construyendo esta pantalla.», y el icono queda oculto a los lectores de pantalla

#### Scenario: Marcador en el catálogo
- **GIVEN** la aplicación construida con `VITE_APP_ENV=dev`
- **WHEN** una persona abre `/catalogo-ui`
- **THEN** ve el marcador «En progreso» entre los componentes
