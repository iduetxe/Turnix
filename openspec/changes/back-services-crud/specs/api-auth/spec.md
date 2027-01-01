# Spec Delta

## MODIFIED Requirements

### Requirement: Servicio en la ruta
Los endpoints que operan sobre datos de un Servicio SHALL seguir el patrón `/api/v1/services/{service_id}/...`. Sin pertenencia al servicio ni rol `SuperAdmin`, SHALL responder `404` sin revelar si existe. Con acceso pero sin el rol requerido, SHALL responder `403`. Fuera de ese prefijo solo hay rutas sin tenant: `/api/v1/me`, la colección `/api/v1/services` (alta de servicios y listado de los servicios accesibles para el usuario) y `/internal/*`.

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

#### Scenario: Colección de servicios sin tenant
- **GIVEN** un administrador del servicio `svc-a` que no pertenece a `svc-b`
- **WHEN** llama a `GET /api/v1/services`
- **THEN** la respuesta es `200` y contiene `svc-a` y no `svc-b`
