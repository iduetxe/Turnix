# api-auth Specification

## Purpose

Define cómo el API del back autentica a quien llama (ID token de Firebase) y cómo autoriza cada petición con su propia base de datos. Recoge el contrato de `GET /api/v1/me`, las rutas de Servicio y el alta del primer superadministrador.

## Requirements

### Requirement: Decisión de autorización documentada
El repositorio SHALL contener `docs/adr/0002-autorizacion-bd-servicio-en-ruta.md` con las secciones Estado, Contexto, Decisión, Alternativas consideradas y Consecuencias. Recoge: Firebase solo identifica, la autorización se resuelve en la BD en cada petición, el Servicio va en la ruta y no hay autorregistro. `docs/architecture.md` §4 SHALL reflejarlo y no dejar *Pendiente* el mecanismo del Servicio activo.

#### Scenario: ADR completo
- **WHEN** se abre `docs/adr/0002-autorizacion-bd-servicio-en-ruta.md`
- **THEN** tiene las cinco secciones y su Estado es «Aceptado»
- **AND** en Alternativas consideradas descarta los custom claims del JWT con sus motivos: revocación con hasta 1 h de retraso, dos fuentes de verdad sin transacción común y límite de 1000 bytes

#### Scenario: Arquitectura sin el punto pendiente
- **WHEN** se lee `docs/architecture.md` §4
- **THEN** describe el Servicio en la ruta `/api/v1/services/{service_id}/...` y enlaza el ADR 0002
- **AND** no contiene el texto que marcaba *Pendiente* el mecanismo para indicar el Servicio activo

### Requirement: Autenticación con ID token de Firebase
Las operaciones del API bajo `/api/v1` que no se declaren públicas SHALL exigir la cabecera `Authorization: Bearer <ID token de Firebase>` (esquema de seguridad `bearerAuth`). Una petición sin token, o con un token inválido, caducado o mal formado, SHALL recibir `401`. `GET /health` y `GET /api/v1/ping` siguen siendo públicas.

#### Scenario: Petición sin token
- **WHEN** se llama a `GET /api/v1/me` sin cabecera `Authorization`
- **THEN** la respuesta es `401`

#### Scenario: Token caducado o inválido
- **GIVEN** un ID token caducado, o una cadena que no es un JWT válido de Firebase
- **WHEN** se llama a `GET /api/v1/me` con `Authorization: Bearer <token>`
- **THEN** la respuesta es `401`

#### Scenario: Endpoints públicos
- **WHEN** se llama a `GET /health` o `GET /api/v1/ping` sin token
- **THEN** la respuesta es `200`

### Requirement: Autorización resuelta en la base de datos
El back SHALL resolver en cada petición el usuario y sus permisos a partir de su propia base de datos, usando el uid del token verificado, sin leer roles ni servicios de claims del token. Un uid válido en Firebase que no exista en la BD o esté desactivado SHALL recibir `403`.

#### Scenario: Usuario de Firebase que no existe en la BD
- **GIVEN** un ID token válido del uid `uid-ficticio-001`, que no tiene fila en la BD
- **WHEN** se llama a `GET /api/v1/me`
- **THEN** la respuesta es `403`

#### Scenario: Usuario desactivado
- **GIVEN** un ID token válido de un usuario que está desactivado en la BD
- **WHEN** se llama a `GET /api/v1/me`
- **THEN** la respuesta es `403`

#### Scenario: Retirada de permisos con efecto inmediato
- **GIVEN** un usuario con un ID token todavía vigente
- **WHEN** se le desactiva en la BD y vuelve a llamar a `GET /api/v1/me` con el mismo token
- **THEN** la respuesta es `403`, sin esperar a que caduque el token

### Requirement: Datos del usuario autenticado
`GET /api/v1/me` (operationId `getMe`, seguridad `bearerAuth`) SHALL devolver `200` con un objeto `{name: string, email: string, is_super_admin: boolean}` con los datos del usuario autenticado guardados en la BD del back.

#### Scenario: Superadministrador autenticado
- **GIVEN** en la BD el usuario `Ana Pérez Ficticia` (`ana.perez@example.com`), activo y con `is_super_admin = true`
- **WHEN** llama a `GET /api/v1/me` con un ID token válido
- **THEN** la respuesta es `200` con `{"name": "Ana Pérez Ficticia", "email": "ana.perez@example.com", "is_super_admin": true}`
- **AND** coincide con el ejemplo `docs/contracts/examples/me-response.json`

### Requirement: Servicio en la ruta
Los endpoints que operan sobre datos de un Servicio SHALL seguir el patrón `/api/v1/services/{service_id}/...`. Sin pertenencia al servicio ni rol `SuperAdmin`, SHALL responder `404` sin revelar si existe. Con acceso pero sin el rol requerido, SHALL responder `403`. Fuera de ese prefijo solo hay rutas sin tenant: `/api/v1/me`, el alta de servicios y `/internal/*`.

#### Scenario: Usuario sin acceso al servicio
- **GIVEN** un administrador del servicio `svc-a` y un servicio `svc-b` al que no pertenece
- **WHEN** llama a cualquier endpoint bajo `/api/v1/services/svc-b/`
- **THEN** la respuesta es `404`, igual que para un `service_id` inexistente

#### Scenario: Rol insuficiente
- **GIVEN** un trabajador del servicio `svc-a`
- **WHEN** llama a un endpoint de `/api/v1/services/svc-a/` reservado a administradores
- **THEN** la respuesta es `403`

#### Scenario: Superadministrador en cualquier servicio
- **GIVEN** un usuario con `is_super_admin = true` que no pertenece a `svc-b`
- **WHEN** llama a un endpoint de administrador bajo `/api/v1/services/svc-b/`
- **THEN** se le autoriza con los permisos del administrador de `svc-b`

### Requirement: Sin autorregistro
Las cuentas SHALL crearse solo desde el back (Admin SDK de Firebase). El registro público de Firebase SHALL estar desactivado y el front no SHALL ofrecer registro.

#### Scenario: Intento de alta directa contra Firebase
- **WHEN** alguien intenta crear una cuenta con email y contraseña directamente contra Firebase Auth del entorno
- **THEN** Firebase rechaza la operación

### Requirement: Alta del primer superadministrador
Un operador SHALL poder crear el primer `SuperAdmin` de un entorno con un comando idempotente del back, que recibe email y nombre. El comando crea el usuario en Firebase y en la BD con `is_super_admin = true` y genera un enlace para que el usuario fije su contraseña. Las contraseñas nunca van en el repositorio, en argumentos ni en logs. `docs/guides/first-superadmin.md` SHALL documentar el procedimiento.

#### Scenario: Primer alta
- **GIVEN** un entorno sin usuarios
- **WHEN** el operador ejecuta `create-superadmin --email ana.perez@example.com --name "Ana Pérez Ficticia"` según la guía
- **THEN** el usuario existe en Firebase y en la BD con `is_super_admin = true`, y se obtiene un enlace para fijar la contraseña

#### Scenario: Repetición idempotente
- **GIVEN** el superadministrador ya creado
- **WHEN** se repite el mismo comando
- **THEN** no se duplica el usuario ni falla, y queda con `is_super_admin = true`

#### Scenario: Verificación tras el alta
- **WHEN** el superadministrador fija su contraseña, inicia sesión y el front llama a `GET /api/v1/me`
- **THEN** recibe su `name` y `is_super_admin: true`
