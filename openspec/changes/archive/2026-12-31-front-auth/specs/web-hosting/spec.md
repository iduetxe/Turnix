# Spec Delta

## MODIFIED Requirements

### Requirement: Publicación del front en el site del entorno
El repositorio SHALL incluir un procedimiento que construya la aplicación de `front/` y la publique en el site de Firebase Hosting del entorno indicado, sirviendo la SPA en cualquier ruta, sin secretos en el contenido publicado. El procedimiento MUST exigir la URL del API del back y la configuración web de Firebase Auth antes de construir.

#### Scenario: Publicación correcta
- **GIVEN** la infraestructura de `dev` aplicada y el site `turnix-dev-web` existente
- **WHEN** se ejecuta el script de publicación de `front/` con el proyecto y el site de `dev`
- **THEN** `https://turnix-dev-web.web.app` responde HTTP 200 con un HTML cuyo `<title>` contiene `Turnix`

#### Scenario: Ruta profunda de la SPA
- **GIVEN** el front publicado en `turnix-dev-web`
- **WHEN** se pide `https://turnix-dev-web.web.app/cualquier/ruta`
- **THEN** la respuesta es HTTP 200 con el mismo documento de la aplicación

#### Scenario: Parámetros ausentes
- **WHEN** se ejecuta el script de publicación sin indicar proyecto o site
- **THEN** el script termina con código distinto de 0, muestra cómo usarlo y no construye ni despliega nada

#### Scenario: Herramienta no disponible
- **WHEN** se ejecuta el script de publicación y la CLI de Firebase no está instalada
- **THEN** el script termina con código distinto de 0 indicando que falta la CLI de Firebase

#### Scenario: Build fallido
- **WHEN** el build de `front/` falla durante la publicación
- **THEN** el script termina con código distinto de 0 y no invoca ningún despliegue

#### Scenario: Configuración de Firebase ausente
- **WHEN** se ejecuta el script de publicación con proyecto, site y `VITE_API_BASE_URL`, pero sin `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` o `VITE_FIREBASE_PROJECT_ID`
- **THEN** el script termina con código distinto de 0 indicando la variable que falta, y no construye ni despliega nada
