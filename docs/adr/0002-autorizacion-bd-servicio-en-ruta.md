# ADR 0002 — Autorización en la base de datos y Servicio en la ruta

## Estado

Aceptado (diciembre 2026). Cambio de OpenSpec `auth-authorization-docs` (issue #25, subtarea de #24).

## Contexto

- La issue #24 introduce el primer sistema de autenticación de Turnix: login con email y contraseña en Firebase Auth / Identity Platform, un back que verifica el token y el primer superadministrador de la plataforma. Lo implementan `arch` (#26), `back` (#27) y `front` (#28), y necesitan una decisión cerrada antes de empezar.
- El PRD (§3) define tres roles: Superadministrador (`SuperAdmin`), Administrador del Servicio y Trabajador. Administradores y trabajadores solo acceden al Servicio al que pertenecen. El superadministrador no pertenece a ningún Servicio: crea Servicios y sus administradores y elige en cada momento el Servicio en el que opera, con los mismos permisos que su administrador. No existe el autorregistro.
- El PRD (§6) exige control de acceso basado en roles y aislamiento estricto de datos entre Servicios (multi-tenant).
- La [arquitectura](../architecture.md) ya fijaba que el front envía el ID token de Firebase en `Authorization: Bearer`, que el back lo verifica con `firebase-admin` y que roles y pertenencias viven en la base de datos del back. Quedaba *Pendiente* cómo se indica el Servicio activo en cada petición.
- Firebase permite guardar roles en *custom claims* del ID token, pero el token se emite con una validez de hasta 1 h y los claims solo cambian al renovarlo.

## Decisión

1. **Firebase Auth solo identifica.** El ID token aporta el uid y el email del usuario. No se usan *custom claims* para roles ni Servicios.
2. **La autorización se resuelve en la base de datos del back en cada petición.**
   - El back verifica el ID token localmente con `firebase-admin` (firma y caducidad con las claves públicas de Google, sin llamar a Firebase en cada petición).
   - Con el uid verificado consulta en su base de datos el usuario, su estado y sus permisos. La base de datos es la única fuente de verdad de roles y pertenencias.
   - Sin token, o con un token inválido, caducado o mal formado: `401`. Token válido pero uid inexistente en la base de datos o usuario desactivado: `403`.
3. **El Servicio va en la ruta.**
   - Los endpoints que operan sobre datos de un Servicio siguen el patrón `/api/v1/services/{service_id}/...`.
   - Antes de cualquier acceso a datos, el back comprueba que el usuario pertenece a ese `service_id` o es `SuperAdmin`. Los repositorios filtran siempre por ese `service_id`.
   - Sin pertenencia al Servicio ni rol `SuperAdmin`: `404`, igual que para un `service_id` inexistente, para no revelar si existe.
   - Con acceso al Servicio pero sin el rol que exige la operación (p. ej. un trabajador en un endpoint de administrador): `403`.
   - El `SuperAdmin` opera en cualquier Servicio con los permisos de su administrador. Cambiar de Servicio es cambiar el `service_id` de la ruta: no hay estado de «Servicio activo» en el back ni en el token.
4. **Rutas sin tenant.** Fuera del prefijo `/api/v1/services/{service_id}` solo quedan:
   - `GET /api/v1/me`: datos del usuario autenticado (`name`, `email`, `is_super_admin`).
   - El alta de Servicios (solo `SuperAdmin`, en una issue posterior).
   - `/internal/*`: callbacks del solver, autenticados con OIDC de su service account, no con el ID token de Firebase.
   - Las rutas públicas `GET /health` y `GET /api/v1/ping`.
5. **Sin autorregistro.** Las cuentas las crea solo el back con el Admin SDK de Firebase. El registro público está desactivado en Firebase y el front no ofrece registro. El primer superadministrador de cada entorno se crea con un comando del back ([guía](../guides/first-superadmin.md)).

El contrato resultante (`bearerAuth`, `GET /api/v1/me` y los códigos de error) está en [`docs/contracts/README.md`](../contracts/README.md#autenticación-bearerauth).

## Alternativas consideradas

- **Roles y Servicios en *custom claims* del JWT de Firebase.** Evitaría la consulta a la base de datos en cada petición, pero:
  - **Revocación con hasta 1 h de retraso**: un cambio de claims no afecta a los ID tokens ya emitidos, que siguen siendo válidos hasta que caducan (hasta 1 h). Retirar un acceso o un rol no tendría efecto inmediato.
  - **Dos fuentes de verdad sin transacción común**: los roles estarían en Firebase y los datos de Servicios y pertenencias en PostgreSQL. Ninguna transacción abarca ambos, así que podrían quedar desincronizados ante un fallo parcial.
  - **Límite de 1000 bytes** de los *custom claims*: no escala a usuarios con varias pertenencias ni a permisos más finos.

  Descartada.

## Consecuencias

- **Positivas**
  - **Revocación inmediata**: desactivar un usuario o retirarle un rol o una pertenencia tiene efecto en la siguiente petición, aunque su ID token siga vigente.
  - Una sola fuente de verdad (la base de datos del back) para usuarios, roles y pertenencias, modificable en la misma transacción que el resto de datos.
  - **Aislamiento multi-tenant explícito**: cada petición de un Servicio lleva su `service_id` en la ruta, se autoriza contra él antes de tocar datos y los repositorios filtran por él. Un usuario sin acceso no puede saber si un Servicio existe (`404`).
  - El cambio de Servicio del `SuperAdmin` no necesita estado en el servidor ni renovar el token, y las URLs del front identifican el Servicio.
- **Negativas / a vigilar**
  - **Una consulta a la base de datos por petición autenticada** para resolver usuario y permisos. Es el precio de la revocación inmediata; cualquier caché que lo reduzca reintroduciría un retraso de revocación y requeriría otro ADR.
  - Toda ruta de datos de un Servicio debe pasar por la comprobación de pertenencia y filtrar por `service_id`; el back debe tener tests de aislamiento que lo cubran.
  - El alta de cuentas depende del back y del Admin SDK: la service account del back necesita permisos para gestionar usuarios de Firebase (#26).
