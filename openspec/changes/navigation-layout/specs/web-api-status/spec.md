# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Estado del API en la página inicial`
- TO: `### Requirement: Estado del API en la página de estado`

## MODIFIED Requirements

### Requirement: Estado del API en la página de estado
La página de estado (`/estado`) SHALL llamar a `GET /api/v1/ping` al cargar y mostrar «Comprobando conexión con el API…» mientras espera, «API: pong (versión <version>)» si responde `200` con el cuerpo esperado, o «No se pudo conectar con el API» si falla. Los textos SHALL estar en español y fuera de los componentes (i18n). Las demás páginas MUST NOT llamar a `GET /api/v1/ping`.

#### Scenario: API disponible
- **GIVEN** el API responde `200` con `{"message": "pong", "version": "3f2c1ab"}`
- **WHEN** se carga la página de estado
- **THEN** se muestra el texto «API: pong (versión 3f2c1ab)»

#### Scenario: Esperando respuesta
- **GIVEN** el API aún no ha respondido
- **WHEN** se carga la página de estado
- **THEN** se muestra «Comprobando conexión con el API…»

#### Scenario: Error de red o CORS
- **GIVEN** la petición al API falla (red caída o bloqueo CORS)
- **WHEN** se carga la página de estado
- **THEN** se muestra «No se pudo conectar con el API» y el resto de la página sigue visible

#### Scenario: Respuesta de error del API
- **GIVEN** el API responde `500`
- **WHEN** se carga la página de estado
- **THEN** se muestra «No se pudo conectar con el API»

#### Scenario: Respuesta con forma inesperada
- **GIVEN** el API responde `200` con `{"foo": "bar"}`
- **WHEN** se carga la página de estado
- **THEN** se muestra «No se pudo conectar con el API»

#### Scenario: Accesibilidad del estado
- **WHEN** se carga la página de estado a 375 px y a 1280 px con el API simulado
- **THEN** el estado se anuncia en una región `role="status"` y axe no reporta violaciones

#### Scenario: La página inicial no comprueba el API
- **WHEN** una persona con sesión iniciada abre `/` y llega a los Cuadrantes de su servicio
- **THEN** no se hace ninguna petición a `GET /api/v1/ping` ni se muestra el estado del API

### Requirement: Publicación con la URL del API
El script de publicación del front SHALL exigir `VITE_API_BASE_URL` en el entorno y pasarla al build; sin ella SHALL terminar con error antes de construir.

#### Scenario: Publicación sin URL del API
- **GIVEN** `VITE_API_BASE_URL` sin definir
- **WHEN** se ejecuta `scripts/deploy.sh turnix-dev-example turnix-dev-web`
- **THEN** termina con código distinto de 0, el mensaje nombra `VITE_API_BASE_URL` y no se ejecutan ni `pnpm build` ni `firebase deploy`

#### Scenario: Publicación con URL del API
- **GIVEN** `VITE_API_BASE_URL=https://turnix-dev-back-abc123-no.a.run.app`
- **WHEN** se ejecuta `scripts/deploy.sh turnix-dev-example turnix-dev-web`
- **THEN** `pnpm build` se ejecuta con esa `VITE_API_BASE_URL` y después se publica como hasta ahora

#### Scenario: Front desplegado contra el back de dev
- **GIVEN** front y back publicados en `dev`
- **WHEN** una persona con sesión iniciada abre `https://turnix-dev-web.web.app/estado`
- **THEN** se muestra «API: pong (versión …)» y la consola del navegador no muestra errores de CORS
