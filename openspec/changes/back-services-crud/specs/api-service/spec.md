# Spec Delta

## ADDED Requirements

### Requirement: Errores 422 en problem+json
Toda respuesta `422` del API SHALL tener cuerpo `application/problem+json` con `type` `about:blank`, `title` `Datos no válidos`, `status` `422`, un `detail` en español y una lista `errors`. `errors` SHALL tener un elemento `{field, message}`, con `message` en español, por cada dato de entrada rechazado, y SHALL ser una lista vacía cuando el rechazo no corresponde a un dato concreto. La respuesta MUST NOT usar el formato de error por defecto del framework.

#### Scenario: Campo obligatorio ausente
- **WHEN** se llama a `POST /api/v1/services` con un token de superadministrador y el cuerpo `{}`
- **THEN** la respuesta es `422` con `Content-Type: application/problem+json`, `"title": "Datos no válidos"` y `"status": 422`
- **AND** `errors` es `[{"field": "name", "message": "Este campo es obligatorio."}]`

#### Scenario: Valor rechazado por una regla del back
- **WHEN** se llama a `POST /api/v1/services` con un token de superadministrador y el cuerpo `{"name": "   "}`
- **THEN** la respuesta es `422` y `errors` es `[{"field": "name", "message": "El nombre no puede estar vacío."}]`
- **AND** coincide con el ejemplo `docs/contracts/examples/validation-problem.json`

#### Scenario: Tipo de dato incorrecto
- **WHEN** se llama a `POST /api/v1/services` con un token de superadministrador y el cuerpo `{"name": 42}`
- **THEN** la respuesta es `422` y `errors` es `[{"field": "name", "message": "El valor no es válido."}]`

#### Scenario: Rechazo que no corresponde a un dato concreto
- **GIVEN** una operación cuyo caso de uso rechaza la petición con el error de validación `La operación no es válida.`, sin referirse a ningún campo
- **WHEN** se llama a esa operación
- **THEN** la respuesta es `422` en `application/problem+json` con `"detail": "La operación no es válida."` y `"errors": []`

#### Scenario: Sin el formato por defecto del framework
- **WHEN** se llama a `POST /api/v1/services` con un token de superadministrador y el cuerpo `{}`
- **THEN** el campo `detail` de la respuesta es un texto, no una lista

### Requirement: Identificación del dato rechazado
En cada elemento de `errors`, `field` SHALL identificar el dato rechazado con su ruta, con los niveles separados por puntos. Un campo del cuerpo va sin prefijo (`name`, `items.0.name`). Un parámetro de consulta, de ruta o de cabecera lleva el prefijo `query.`, `path.` o `header.`. Un error del cuerpo completo, incluido un cuerpo que no es JSON válido, usa `body`.

#### Scenario: Campo del cuerpo
- **WHEN** se llama a `POST /api/v1/services` con un token de superadministrador y el cuerpo `{"name": 42}`
- **THEN** el único elemento de `errors` tiene `"field": "name"`

#### Scenario: Parámetro de consulta
- **GIVEN** una operación con un parámetro de consulta entero `limit`
- **WHEN** se llama con `?limit=abc`
- **THEN** la respuesta es `422` y `errors` es `[{"field": "query.limit", "message": "El valor no es válido."}]`

#### Scenario: Cuerpo que no es JSON
- **WHEN** se llama a `POST /api/v1/services` con un token de superadministrador, `Content-Type: application/json` y el cuerpo `{"name":`
- **THEN** la respuesta es `422` y `errors` es `[{"field": "body", "message": "El cuerpo no es un JSON válido."}]`

### Requirement: Orden entre autenticación, autorización y validación
En una operación con `bearerAuth`, una petición cuyo cuerpo es JSON bien formado SHALL comprobarse en este orden: autenticación (`401`), autorización (`403`) y validación de los datos (`422`). Como única excepción, un cuerpo que no es JSON válido MAY recibir `422` antes de comprobar el token y el rol; esa respuesta MUST NOT incluir ningún dato guardado en el back.

#### Scenario: Datos no válidos sin token
- **WHEN** se llama a `POST /api/v1/services` sin cabecera `Authorization` y con el cuerpo `{}`
- **THEN** la respuesta es `401`, no `422`

#### Scenario: Datos no válidos sin el rol requerido
- **GIVEN** `Luis Gómez Ficticio`, autenticado y sin `is_super_admin`
- **WHEN** llama a `POST /api/v1/services` con el cuerpo `{"name": "   "}`
- **THEN** la respuesta es `403`, no `422`

#### Scenario: JSON mal formado sin token
- **WHEN** se llama a `POST /api/v1/services` sin cabecera `Authorization`, con `Content-Type: application/json` y el cuerpo `{"name":`
- **THEN** la respuesta es `422` y `errors` es `[{"field": "body", "message": "El cuerpo no es un JSON válido."}]`
- **AND** no se ha creado ningún Servicio
