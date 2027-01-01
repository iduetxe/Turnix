# Proposal

Issue: [#45 — Back - Crud Servicios](https://github.com/iduetxe/Turnix/issues/45), subtarea de [#44 — Cambiar de servicio y crear servicio nuevo](https://github.com/iduetxe/Turnix/issues/44). Rama `feature/45-back-services-crud`.

## Why

El back ya autentica usuarios (#27), pero no existe ningún Servicio (tenant) ni forma de saber a cuáles pertenece un usuario. Sin eso, el superadministrador no puede dar de alta Servicios y la página de selección de Servicio de #44 no tiene de dónde leer la lista.

Cubre PRD §2.1 (Servicio como tenant), §3 (solo el superadministrador crea Servicios; administradores y trabajadores solo acceden a los Servicios a los que pertenecen) y §6 (control de acceso por roles y aislamiento entre Servicios).

## What Changes

- **Alta de Servicios**: `POST /api/v1/services` crea un Servicio con su nombre. Solo el superadministrador (`SuperAdmin`); el resto recibe `403`.
- **Listado de Servicios accesibles**: `GET /api/v1/services` devuelve, de cada Servicio, su `id`, `name` y `created_at`.
  - Superadministrador: todos los Servicios activos.
  - Cualquier otro usuario: solo los Servicios activos en los que tiene una pertenencia activa, como administrador o como trabajador.
- **Tablas `services` y `service_memberships`** (modelo acordado en el design D11 de `back-auth-users`) con su migración. En este cambio las pertenencias solo las lee el listado: no hay ningún endpoint que las cree.
- **Nombre del Servicio**: se guarda sin espacios en los extremos; tiene entre 1 y 100 caracteres y no admite caracteres de control ni de formato invisibles. **Se permiten nombres repetidos** (decisión del humano): los Servicios se distinguen por su `id`.
- **Errores de validación en `application/problem+json`** (decisión del humano): todo `422` del API deja el formato por defecto de FastAPI y pasa a `application/problem+json`, siempre con una lista `errors` de `{field, message}` en español (vacía si el error no es de un dato concreto). Aplica a todos los endpoints, presentes y futuros.
- **Glosario**: dos términos nuevos, con las definiciones confirmadas por el humano: «Pertenencia» → `ServiceMembership` y «Rol en el Servicio» → `ServiceRole`.
- **Contrato**: `docs/contracts/openapi.yaml` sube a `0.3.0` con las dos operaciones nuevas (`createService`, `listServices`) y el cuerpo de error `422`. **Modifica un contrato entre componentes** (front ↔ back).
- El front solo regenera su cliente de API (`schema.gen.ts`); no cambia su comportamiento.

### Decisiones del humano durante la planificación

- Alcance: solo crear y listar.
- Nombres de Servicio repetidos permitidos.
- Todo `422` en `application/problem+json`, siempre con `errors`.
- Un cuerpo JSON mal formado puede recibir `422` antes de comprobar el token y el rol; con JSON bien formado el orden es `401` → `403` → `422`. Se documenta como excepción.
- `GET /api/v1/services` vive en la misma colección que el alta que nombra el [ADR 0002](../../../docs/adr/0002-autorizacion-bd-servicio-en-ruta.md). No se escribe un ADR nuevo ni se edita el 0002.
- Los valores del rol son `admin` y `worker` (D11), con fila propia en el glosario.

### Supuestos menores (se aceptan al aprobar la propuesta)

- La respuesta del listado es `{"items": [...]}`, sin paginación (#44 busca por texto en el navegador), ordenada por nombre sin distinguir mayúsculas.
- El listado no incluye el rol del usuario en cada Servicio. Se puede añadir después sin romper el contrato.
- `services.is_active` existe (D11) pero ningún endpoint lo cambia todavía. Un Servicio desactivado no se lista a nadie, tampoco al superadministrador. La issue pide «todos los servicios creados»: hoy coincide con «todos los activos», porque no hay forma de desactivar un Servicio desde el API.
- El rol se guarda como `text` con una restricción CHECK, no como tipo `ENUM` nativo de PostgreSQL (D11 decía «enum»): mismos valores permitidos, migraciones más sencillas.
- Límite de 100 caracteres para el nombre y rechazo de caracteres de control y de formato invisibles.

## Capabilities

### New Capabilities

- `api-services`: alta de Servicios por el superadministrador, listado de los Servicios accesibles para cada usuario y pertenencias de los usuarios a los Servicios.

### Modified Capabilities

- `api-auth`: el requisito «Servicio en la ruta» nombra la colección `/api/v1/services` (alta y listado) entre las rutas sin tenant.
- `api-contract`: el requisito «Contrato OpenAPI versionado» sube a `0.3.0` e incluye `/api/v1/services`.
- `api-service`: requisitos nuevos sobre el formato de los errores `422` (`application/problem+json` con `errors`) y sobre el orden entre autenticación, autorización y validación.

## Impact

- **Carpetas afectadas**: `docs` (contrato, ejemplos, glosario, arquitectura), `back` (módulo `services/`, `core/`, `users/dependencies.py`, migración, `back/AGENTS.md`) y `front` (solo regenerar `src/api/schema.gen.ts`).
- **No afectadas**: `solver`, `arch`.
- **Base de datos**: migración nueva con dos tablas. Solo añade; compatible con la versión desplegada. Tras el merge, el humano la aplica en `dev` con el job de administración.
- **Aislamiento multi-tenant**: el listado es la primera consulta que depende de las pertenencias. Lleva tests de aislamiento (un usuario no ve Servicios a los que no pertenece).
- **Dependencias nuevas**: ninguna.
- **Fuera de alcance**:
  - Renombrar, consultar por `id`, desactivar o borrar Servicios.
  - Alta del administrador del Servicio y de trabajadores, y cualquier endpoint que cree o modifique pertenencias.
  - La comprobación de acceso a `/api/v1/services/{service_id}/...` (`404`/`403`) y el módulo `auth/`.
  - La página de selección de Servicio del front (#44).
  - Pasar a `application/problem+json` los errores que no son `422` y hoy genera el framework (p. ej. `404` de ruta inexistente o `405`).
