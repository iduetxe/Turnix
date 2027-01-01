# Spec Delta

## Purpose

Define cómo el API da de alta Servicios (tenants) y cómo cada usuario obtiene la lista de los Servicios a los que tiene acceso, a partir de sus pertenencias guardadas en la base de datos del back.

## ADDED Requirements

### Requirement: Alta de Servicios
`POST /api/v1/services` (operationId `createService`, seguridad `bearerAuth`) SHALL crear un Servicio activo a partir de `{name: string}` y responder `201` con `{id, name, created_at}`: `id` es un UUID generado por el back y `created_at` la fecha y hora de creación en ISO 8601 con zona UTC. El nombre SHALL guardarse sin espacios en los extremos. Dos Servicios MAY tener el mismo nombre.

#### Scenario: Alta correcta
- **GIVEN** la superadministradora `Ana Pérez Ficticia` (`ana.perez@example.com`) autenticada
- **WHEN** llama a `POST /api/v1/services` con `{"name": "Pediatría Ficticia"}`
- **THEN** la respuesta es `201` con un `id` UUID, `"name": "Pediatría Ficticia"` y un `created_at` en UTC
- **AND** el Servicio queda guardado y aparece en `GET /api/v1/services`

#### Scenario: Nombre con espacios en los extremos
- **GIVEN** la superadministradora autenticada
- **WHEN** llama a `POST /api/v1/services` con `{"name": "  Urgencias Ficticias  "}`
- **THEN** la respuesta es `201` con `"name": "Urgencias Ficticias"`

#### Scenario: Nombre repetido
- **GIVEN** un Servicio existente llamado `Pediatría Ficticia`
- **WHEN** la superadministradora llama a `POST /api/v1/services` con `{"name": "Pediatría Ficticia"}`
- **THEN** la respuesta es `201` con un `id` distinto del Servicio existente
- **AND** existen dos Servicios con ese nombre

### Requirement: Alta reservada al superadministrador
Solo un usuario con `is_super_admin = true` SHALL poder crear Servicios. Cualquier otro usuario autenticado SHALL recibir `403` y MUST NOT crearse ningún Servicio. Sin token, o con un token inválido, la respuesta SHALL ser `401`.

#### Scenario: Administrador de un Servicio
- **GIVEN** `Luis Gómez Ficticio` (`luis.gomez@example.com`), sin `is_super_admin` y con pertenencia `admin` en `Pediatría Ficticia`
- **WHEN** llama a `POST /api/v1/services` con `{"name": "UCI Ficticia"}`
- **THEN** la respuesta es `403` en `application/problem+json` con `title` `Acceso denegado`
- **AND** no se ha creado ningún Servicio

#### Scenario: Trabajador de un Servicio
- **GIVEN** un usuario sin `is_super_admin` y con pertenencia `worker` en `Pediatría Ficticia`
- **WHEN** llama a `POST /api/v1/services` con `{"name": "UCI Ficticia"}`
- **THEN** la respuesta es `403` y no se ha creado ningún Servicio

#### Scenario: Sin token
- **WHEN** se llama a `POST /api/v1/services` con `{"name": "UCI Ficticia"}` y sin cabecera `Authorization`
- **THEN** la respuesta es `401` y no se ha creado ningún Servicio

### Requirement: Validación del nombre del Servicio
El nombre de un Servicio SHALL tener, una vez quitados los espacios de los extremos, entre 1 y 100 caracteres, y MUST NOT contener caracteres de control ni de formato invisibles (categorías Unicode `Cc` y `Cf`). Un alta con el nombre ausente, vacío, solo con espacios, con alguno de esos caracteres o de más de 100 caracteres SHALL recibir `422` y MUST NOT crear ningún Servicio.

#### Scenario: Nombre vacío o solo espacios
- **WHEN** la superadministradora llama a `POST /api/v1/services` con `{"name": "   "}`
- **THEN** la respuesta es `422` con un error del campo `name` y el mensaje `El nombre no puede estar vacío.`
- **AND** no se ha creado ningún Servicio

#### Scenario: Nombre ausente
- **WHEN** la superadministradora llama a `POST /api/v1/services` con `{}`
- **THEN** la respuesta es `422` con un error del campo `name` y el mensaje `Este campo es obligatorio.`

#### Scenario: Nombre demasiado largo
- **WHEN** la superadministradora llama a `POST /api/v1/services` con un `name` de 101 caracteres
- **THEN** la respuesta es `422` con un error del campo `name` y el mensaje `El nombre no puede superar los 100 caracteres.`

#### Scenario: Nombre de longitud máxima
- **WHEN** la superadministradora llama a `POST /api/v1/services` con un `name` de 100 caracteres
- **THEN** la respuesta es `201`

#### Scenario: Carácter de control
- **WHEN** la superadministradora llama a `POST /api/v1/services` con `{"name": "UCI\u0000Ficticia"}` o con `{"name": "UCI\nFicticia"}`
- **THEN** la respuesta es `422` con un error del campo `name` y el mensaje `El nombre contiene caracteres no permitidos.`
- **AND** no se ha creado ningún Servicio

#### Scenario: Nombre sin ningún carácter visible
- **WHEN** la superadministradora llama a `POST /api/v1/services` con `{"name": "​"}` (espacio de ancho cero)
- **THEN** la respuesta es `422` con un error del campo `name` y el mensaje `El nombre contiene caracteres no permitidos.`

### Requirement: Listado de Servicios accesibles
`GET /api/v1/services` (operationId `listServices`, seguridad `bearerAuth`) SHALL responder `200` con `{items: [{id, name, created_at}]}`. Para un superadministrador, `items` SHALL contener todos los Servicios activos. Para cualquier otro usuario, SHALL contener solo los Servicios activos en los que tiene una pertenencia activa, sea cual sea su rol. Sin token, la respuesta SHALL ser `401`; con un usuario inexistente o desactivado, `403`.

#### Scenario: Superadministrador
- **GIVEN** los Servicios activos `Pediatría Ficticia`, `UCI Ficticia` y `Urgencias Ficticias`, y la superadministradora `Ana Pérez Ficticia`, que no tiene ninguna pertenencia
- **WHEN** llama a `GET /api/v1/services`
- **THEN** la respuesta es `200` y `items` contiene los tres Servicios

#### Scenario: Usuario con varios Servicios y roles distintos
- **GIVEN** los mismos tres Servicios y `Luis Gómez Ficticio`, sin `is_super_admin`, con pertenencia `admin` en `Pediatría Ficticia` y `worker` en `Urgencias Ficticias`
- **WHEN** llama a `GET /api/v1/services`
- **THEN** la respuesta es `200` y `items` contiene exactamente `Pediatría Ficticia` y `Urgencias Ficticias`

#### Scenario: Usuario sin pertenencias
- **GIVEN** un usuario activo, sin `is_super_admin` y sin ninguna pertenencia
- **WHEN** llama a `GET /api/v1/services`
- **THEN** la respuesta es `200` con `{"items": []}`

#### Scenario: Sin token
- **WHEN** se llama a `GET /api/v1/services` sin cabecera `Authorization`
- **THEN** la respuesta es `401`

#### Scenario: Usuario desactivado
- **GIVEN** un usuario desactivado en la BD que tiene una pertenencia activa en `Pediatría Ficticia`
- **WHEN** llama a `GET /api/v1/services` con un ID token válido
- **THEN** la respuesta es `403`

### Requirement: Aislamiento del listado de Servicios
El listado MUST NOT revelar a un usuario que no es superadministrador ningún dato de un Servicio en el que no tiene una pertenencia activa. Desactivar una pertenencia SHALL tener efecto en la siguiente petición, aunque el ID token siga vigente.

#### Scenario: Servicio ajeno
- **GIVEN** `Luis Gómez Ficticio` con pertenencia solo en `Pediatría Ficticia`, y el Servicio `UCI Ficticia`, en el que solo tiene pertenencia otro usuario
- **WHEN** Luis llama a `GET /api/v1/services`
- **THEN** `items` contiene solo `Pediatría Ficticia`
- **AND** ni el `id` ni el nombre de `UCI Ficticia` aparecen en la respuesta

#### Scenario: Pertenencia desactivada
- **GIVEN** `Luis Gómez Ficticio` con una pertenencia activa en `Pediatría Ficticia` y otra desactivada en `Urgencias Ficticias`
- **WHEN** llama a `GET /api/v1/services`
- **THEN** `items` contiene solo `Pediatría Ficticia`

#### Scenario: Retirada de acceso con efecto inmediato
- **GIVEN** `Luis Gómez Ficticio` con un ID token vigente y una pertenencia activa en `Pediatría Ficticia`, que ya ha recibido ese Servicio en el listado
- **WHEN** se desactiva su pertenencia en la BD y vuelve a llamar a `GET /api/v1/services` con el mismo token
- **THEN** `Pediatría Ficticia` ya no aparece en `items`

### Requirement: Orden y contenido del listado
Los Servicios del listado SHALL ir ordenados alfabéticamente por nombre, sin distinguir mayúsculas de minúsculas y con las letras acentuadas junto a su letra base; a igual nombre, por fecha de creación ascendente. Cada elemento SHALL tener exactamente `id`, `name` y `created_at`. El listado no se pagina. Un Servicio desactivado MUST NOT aparecer en el listado de ningún usuario, tampoco en el de un superadministrador.

#### Scenario: Orden por nombre
- **GIVEN** los Servicios `urgencias Ficticias`, `Pediatría Ficticia` y `UCI Ficticia`, creados en ese orden
- **WHEN** la superadministradora llama a `GET /api/v1/services`
- **THEN** `items` llega en el orden `Pediatría Ficticia`, `UCI Ficticia`, `urgencias Ficticias`

#### Scenario: Nombre que empieza por una letra acentuada
- **GIVEN** los Servicios `Pediatría Ficticia`, `Área Ficticia` y `Urgencias Ficticias`
- **WHEN** la superadministradora llama a `GET /api/v1/services`
- **THEN** `items` llega en el orden `Área Ficticia`, `Pediatría Ficticia`, `Urgencias Ficticias`

#### Scenario: Nombres repetidos
- **GIVEN** dos Servicios llamados `Pediatría Ficticia`, creados a las 09:00 y a las 10:00 del 1 de enero de 2027
- **WHEN** la superadministradora llama a `GET /api/v1/services`
- **THEN** aparecen los dos, primero el creado a las 09:00

#### Scenario: Ejemplo del contrato
- **WHEN** se compara la respuesta de `GET /api/v1/services` con `docs/contracts/examples/service-list-response.json`
- **THEN** cada elemento tiene las claves `id`, `name` y `created_at` y ninguna más

#### Scenario: Servicio desactivado
- **GIVEN** el Servicio `UCI Ficticia` desactivado en la BD, con una pertenencia activa de `Luis Gómez Ficticio`
- **WHEN** Luis, o la superadministradora, llama a `GET /api/v1/services`
- **THEN** `UCI Ficticia` no aparece en `items`

### Requirement: Pertenencia de un usuario a un Servicio
El back SHALL guardar cada pertenencia como el vínculo entre un usuario y un Servicio con un rol, `admin` o `worker`, y un estado activo o desactivado. Un usuario SHALL poder tener pertenencias en varios Servicios, con como máximo una por Servicio. La base de datos MUST rechazar una pertenencia duplicada, un rol distinto de `admin` y `worker`, y una pertenencia a un usuario o Servicio que no existe.

#### Scenario: Usuario en dos Servicios
- **GIVEN** el usuario `Luis Gómez Ficticio` y los Servicios `Pediatría Ficticia` y `Urgencias Ficticias`
- **WHEN** se guardan una pertenencia `admin` en el primero y una `worker` en el segundo
- **THEN** las dos quedan guardadas y activas

#### Scenario: Pertenencia duplicada
- **GIVEN** una pertenencia `worker` de `Luis Gómez Ficticio` en `Pediatría Ficticia`
- **WHEN** se intenta guardar otra pertenencia del mismo usuario en el mismo Servicio
- **THEN** la base de datos la rechaza

#### Scenario: Rol no válido
- **WHEN** se intenta guardar una pertenencia con el rol `owner`
- **THEN** la base de datos la rechaza

#### Scenario: Servicio inexistente
- **WHEN** se intenta guardar una pertenencia de `Luis Gómez Ficticio` en un `service_id` que no existe
- **THEN** la base de datos la rechaza

#### Scenario: Usuario inexistente
- **WHEN** se intenta guardar una pertenencia en `Pediatría Ficticia` para el `user_id` `00000000-0000-4000-8000-0000000000ff`, que no existe
- **THEN** la base de datos la rechaza
