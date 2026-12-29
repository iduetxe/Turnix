# api-service Specification

## Purpose

Comportamiento HTTP base del API del back de Turnix: comprobación de vida para la plataforma, endpoint de comprobación del circuito front → back, prefijo versionado y política de orígenes cruzados (CORS).

## Requirements

### Requirement: Liveness del API
El back SHALL exponer `GET /health`, fuera del prefijo `/api/v1` y sin autenticación, que responde `200` con `{"status": "ok"}` en JSON sin depender de ningún servicio externo.

#### Scenario: Liveness responde
- **WHEN** se hace `GET /health`
- **THEN** la respuesta es `200`, con `Content-Type: application/json` y cuerpo `{"status": "ok"}`

#### Scenario: Liveness desplegado en Cloud Run
- **GIVEN** el back desplegado en Cloud Run de `dev`
- **WHEN** se hace `curl -sf https://<url-del-back>/health`
- **THEN** el comando termina con código 0 y devuelve `{"status":"ok"}`

### Requirement: Endpoint de comprobación versionado
El back SHALL exponer `GET /api/v1/ping`, que responde `200` con `{"message": "pong", "version": <string>}`. `version` es la versión de la aplicación desplegada (variable de entorno `APP_VERSION`) y, si no está definida, la versión del paquete del back.

#### Scenario: Ping con versión configurada
- **GIVEN** `APP_VERSION=3f2c1ab`
- **WHEN** se hace `GET /api/v1/ping`
- **THEN** la respuesta es `200` con cuerpo `{"message": "pong", "version": "3f2c1ab"}`

#### Scenario: Ping sin versión configurada
- **GIVEN** `APP_VERSION` sin definir y el paquete del back en versión `0.1.0`
- **WHEN** se hace `GET /api/v1/ping`
- **THEN** la respuesta es `200` con cuerpo `{"message": "pong", "version": "0.1.0"}`

#### Scenario: Método no permitido
- **WHEN** se hace `POST /api/v1/ping`
- **THEN** la respuesta es `405`

#### Scenario: Ruta inexistente bajo el prefijo
- **WHEN** se hace `GET /api/v1/no-existe`
- **THEN** la respuesta es `404`

### Requirement: Prefijo de API versionado común
Todos los endpoints de negocio del back SHALL colgar de un único router con prefijo `/api/v1`, de modo que una dependencia común (p. ej. el usuario autenticado) pueda aplicarse a todos ellos en un solo punto; `GET /health` queda fuera de ese router.

#### Scenario: Dependencia común aplicada al router
- **GIVEN** una dependencia de prueba que rechaza con `401` registrada en el router `/api/v1`
- **WHEN** se hace `GET /api/v1/ping` y `GET /health`
- **THEN** `/api/v1/ping` responde `401` y `/health` responde `200`

### Requirement: CORS limitado a orígenes configurados
El back SHALL aceptar peticiones de orígenes cruzados solo desde la lista de `CORS_ALLOWED_ORIGINS` (separada por comas), permitiendo las cabeceras `Authorization` y `Content-Type` y sin credenciales de cookies. Sin la variable, SHALL permitir solo `http://localhost:5173` y `http://localhost:4173`.

#### Scenario: Preflight desde el front desplegado
- **GIVEN** `CORS_ALLOWED_ORIGINS=https://turnix-dev-web.web.app,https://turnix-dev-web.firebaseapp.com`
- **WHEN** llega `OPTIONS /api/v1/ping` con `Origin: https://turnix-dev-web.web.app`, `Access-Control-Request-Method: GET` y `Access-Control-Request-Headers: authorization`
- **THEN** la respuesta es `200`, `Access-Control-Allow-Origin` vale `https://turnix-dev-web.web.app` y `Access-Control-Allow-Headers` incluye `authorization`

#### Scenario: Petición simple desde origen permitido
- **GIVEN** la misma configuración
- **WHEN** llega `GET /api/v1/ping` con `Origin: https://turnix-dev-web.firebaseapp.com`
- **THEN** la respuesta es `200` y `Access-Control-Allow-Origin` vale `https://turnix-dev-web.firebaseapp.com`

#### Scenario: Origen no permitido
- **GIVEN** la misma configuración
- **WHEN** llega `GET /api/v1/ping` con `Origin: https://evil.example.com`
- **THEN** la respuesta no incluye la cabecera `Access-Control-Allow-Origin`

#### Scenario: Preflight desde origen no permitido
- **GIVEN** la misma configuración
- **WHEN** llega un preflight `OPTIONS /api/v1/ping` con `Origin: https://evil.example.com`
- **THEN** la respuesta es `400` y no incluye `Access-Control-Allow-Origin`

#### Scenario: Valores por defecto en desarrollo
- **GIVEN** `CORS_ALLOWED_ORIGINS` sin definir
- **WHEN** llega `GET /api/v1/ping` con `Origin: http://localhost:5173`
- **THEN** `Access-Control-Allow-Origin` vale `http://localhost:5173`
- **AND** con `Origin: https://turnix-dev-web.web.app` la respuesta no incluye `Access-Control-Allow-Origin`

### Requirement: Contenedor ejecutable en Cloud Run
El back SHALL distribuirse como imagen de contenedor que escucha en el puerto indicado por la variable `PORT` (por defecto `8080`), se ejecuta con un usuario no `root` y fija `APP_VERSION` a partir de un argumento de build.

#### Scenario: Contenedor local
- **GIVEN** la imagen construida con `docker build --build-arg APP_VERSION=local-test -t turnix-back back/`
- **WHEN** se ejecuta `docker run -p 8080:8080 turnix-back` y se pide `GET http://localhost:8080/api/v1/ping`
- **THEN** la respuesta es `200` con `{"message": "pong", "version": "local-test"}`

#### Scenario: Usuario no root
- **WHEN** se inspecciona la imagen con `docker run --rm --entrypoint id turnix-back -u`
- **THEN** el identificador de usuario es distinto de `0`
