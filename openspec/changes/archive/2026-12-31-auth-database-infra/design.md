# Design

## Context

Ver `proposal.md` (Why). Estado actual de `arch/` relevante para el diseño:

- `envs/dev/main.tf` compone `hosting` (importa `google_firebase_project`), `ci-identity`, `registry` y `back` (`modules/run-service`). Solo existe `dev`.
- `modules/run-service` crea la SA `turnix-<env>-<component>` y el servicio. Solo admite variables `env` en claro y no tiene `vpc_access`. Ignora los cambios de imagen de `back/scripts/deploy-back.sh` (`gcloud run services update --image`, que no toca variables ni red).
- Las APIs se habilitan solo en `bootstrap/` (`google_project_service.base`), con un test que fija la lista (`bootstrap/tests/apis.tftest.hcl`).
- Verificación sin credenciales:
  - `terraform test` con `mock_provider` y `command = plan`, por módulo y en `envs/dev` (`dev.tftest.hcl` con `override_resource`).
  - `envs/dev/tests/import_test.sh`, que comprueba el recuento exacto del plan (`1 to import, 16 to add…`) y la ausencia de roles primitivos.
- `arch/AGENTS.md`:
  - una SA por componente con mínimo privilegio;
  - Cloud SQL sin IP pública;
  - ningún secreto en el estado ni en las salidas;
  - ningún recurso nuevo sin reflejo en `docs/architecture.md` (+ ADR).

## Goals / Non-Goals

**Goals:**
- Dejar `dev` listo para que #27 (back) y #28 (front) se desplieguen sin tocar `arch/`.
- Que no exista ninguna contraseña de BD, ni en el estado de Terraform ni fuera de él, para el back.
- Módulos reutilizables para `prod` cuando exista (todo lo específico del entorno en `envs/<entorno>`).

**Non-Goals:**
- Ejecutar el apply o conceder los privilegios SQL iniciales (lo hace el humano).
- Acceso con `psql` o clientes de escritorio (bastión IAP), alta disponibilidad de Cloud SQL y Secret Manager (no hay secretos que guardar en este cambio).
- Que el pipeline del back actualice la imagen del job de administración.

## Decisions

### D1. Módulos nuevos, uno por responsabilidad
- `network`: VPC, subred, rango PSA y `google_service_networking_connection`.
- `database`: `google_sql_database_instance`, `google_sql_database` y los `google_sql_user` IAM.
- `identity`: `google_identity_platform_config`.
- `run-job`: `google_cloud_run_v2_job`.

Son los nombres que ya anticipa `arch/AGENTS.md`. `envs/dev` los compone y concede la IAM de proyecto, como ya hace con la SA de despliegue.

*Alternativa descartada*: un único módulo `auth` con todo. Mezcla ciclos de vida distintos (la red y la BD sobreviven a cambios de auth) y no encaja con la estructura prevista.

### D2. Direct VPC egress en lugar de conector de VPC
El back y el job usan `template.vpc_access.network_interfaces { network, subnetwork }` con `egress = "PRIVATE_RANGES_ONLY"`.
- Solo va por la VPC el tráfico a IPs privadas (la instancia).
- La API de Cloud SQL Admin (que consulta el connector), Firebase y las demás APIs de Google siguen por Internet.
- Subred `/26` dedicada (`turnix-<env>-run`, `10.10.0.0/26` en dev), suficiente para el escalado de Cloud Run en dev.

*Alternativa descartada*: Serverless VPC Access connector. Tiene instancias siempre encendidas con coste fijo y es un recurso más que mantener, en contra de «escalar a cero».

### D3. Cloud SQL Python Connector con autenticación IAM
El back (#27) se conecta con `cloud-sql-python-connector` (`ip_type=PRIVATE`, `enable_iam_auth=True`, driver `pg8000` o `asyncpg`, a elegir en #27). El connector:
- obtiene certificados efímeros de la API de Cloud SQL Admin, lo que requiere `roles/cloudsql.client`;
- se conecta por la VPC a la IP privada con TLS mutuo;
- se autentica con un token OAuth de la SA del back como contraseña de un usuario IAM, lo que requiere `roles/cloudsql.instanceUser`.

Configuración:
- La instancia activa el flag `cloudsql.iam_authentication = on`.
- `modules/database` crea el usuario `google_sql_user` de tipo `CLOUD_IAM_SERVICE_ACCOUNT` con nombre `turnix-<env>-back@<proyecto>.iam` (email de la SA sin `.gserviceaccount.com`).
- Ningún usuario `BUILT_IN` lo gestiona Terraform, y no se crea ningún secreto.

Variables acordadas con #27, en claro: `DB_INSTANCE_CONNECTION_NAME` (`<proyecto>:<región>:turnix-<env>-db`), `DB_NAME` y `DB_USER`. Se documentan en `docs/architecture.md`. En local, los tests de integración del back siguen usando PostgreSQL en Docker con usuario y contraseña de prueba, sin el connector.

*Alternativas descartadas*:
- Usuario y contraseña con el secreto en Secret Manager (lo aprobado inicialmente). Hay una credencial que custodiar y rotar, y la contraseña tendría que crearse fuera de Terraform. El humano prefirió el connector.
- Conexión directa a la IP privada con `DB_HOST`. Sin el connector no hay autenticación IAM ni TLS gestionado.

### D4. Cloud SQL de dev: PostgreSQL 17, el tier más barato
- `POSTGRES_17`: la última versión GA en Cloud SQL. PostgreSQL 19 está en Preview desde el 17/12/2026; se podrá subir con una actualización de versión mayor in situ cuando sea GA.
- Edición `ENTERPRISE` y tier por variable, `db-f1-micro` en dev. Es el más barato: CPU compartida, sin SLA, pocos euros al mes. Cloud SQL no tiene capa gratuita permanente, y la prueba de 30 días (Enterprise Plus, sin backups) no encaja con Terraform ni con los backups.
- Disco SSD de 10 GB con autoaumento, zonal.
- Backups automáticos; PITR por variable (desactivado en dev).
- `deletion_protection = true` también en dev, para que cualquier destrucción sea explícita.
- `ssl_mode = ENCRYPTED_ONLY`.
- Flags de auditoría que pide checkov (`log_connections`, `log_disconnections`, `log_checkpoints`, `log_lock_waits`, `log_min_duration_statement = -1`…) además de `cloudsql.iam_authentication`.
- `user_labels` obligatorias.

Los `#checkov:skip` que queden se justifican en línea. El back debe usar `postgres:17` en su `docker compose` (#27).

### D5. Privilegios SQL iniciales: un paso manual único
Un usuario IAM se crea sin privilegios sobre los objetos. En PostgreSQL 15+ el esquema `public` pertenece a `pg_database_owner`, así que hacen falta dos concesiones una sola vez:
- **Back**: la propiedad de la BD `turnix`, para que sus migraciones creen el esquema (`ALTER DATABASE turnix OWNER TO "turnix-dev-back@<proyecto>.iam"`). Como `postgres` no es miembro de ese rol, antes se le añade (`GRANT "<rol>" TO postgres`) y después se le retira (comprobado en dev).
- **Personas**: lectura (`GRANT pg_read_all_data TO "<email>"`), y escritura solo si se pide.

Las hace el humano desde Cloud SQL Studio, entrando con el usuario `postgres`:
- fija su contraseña con `gcloud sql users set-password postgres --instance=… --prompt-for-password`;
- la usa solo para esto, sin guardarla en ningún sitio versionado.

Se documenta en `docs/guides/deploy-dev.md`.

*Alternativa*: si el provider fijado admite roles de BD en `google_sql_user` (p. ej. `database_roles`), la tarea 4.1 lo usa en lugar del paso manual y lo anota. No cambia las specs.

### D6. Cloud SQL Studio para las consultas de las personas
- La variable `db_studio_users` (`list(string)` de emails, vacía por defecto) solo tiene valores reales en el `terraform.tfvars` no versionado.
- Por cada email se crea un `google_sql_user` de tipo `CLOUD_IAM_USER` y los `google_project_iam_member` `roles/cloudsql.studioUser` y `roles/cloudsql.instanceUser`.
- Cloud SQL Studio funciona desde la consola sin red propia y con instancias de solo IP privada por acceso privado a servicios. La tarea 9.3 lo confirma con la documentación vigente; si no fuera así, se para y se reporta.

*Alternativa descartada*: bastión e2-micro con IAP y Auth Proxy. Tiene coste fijo y añade superficie de red para un uso esporádico; queda para otra issue si hace falta `psql`.

### D7. `run-service` ampliado sin romper a sus usuarios
Nueva entrada opcional `vpc_egress`: `object({ network, subnetwork, egress })`, `null` por defecto, que genera `vpc_access`. Con `null` el plan actual no cambia. No se añade `secret_env`: ningún consumidor lo necesita todavía.

### D8. Job de administración `turnix-<env>-back-admin`
`modules/run-job` (`google_cloud_run_v2_job`) recibe:
- `service_account_email`: no crea SA; reutiliza la del back, que ya tiene exactamente los permisos que necesitan los comandos de administración;
- la imagen, `env` y `vpc_egress`;
- `max_retries = 0`, porque un comando de administración no se reintenta solo;
- un `timeout` corto.

Ignora los cambios de imagen y de argumentos (`lifecycle.ignore_changes`): el operador pasa los argumentos con `--args` en cada ejecución. La imagen se actualiza a mano con `gcloud run jobs update --image` hasta que el pipeline del back lo haga.

No tiene ningún binding de invocación: solo puede ejecutarlo quien tenga `run.jobs.run` en el proyecto (el humano).

*Alternativa descartada*: ejecutar los comandos en local. Desde el portátil no hay ruta a la IP privada.

Es un recurso nuevo respecto a `docs/architecture.md`, así que se documenta en el ADR 0003 junto con D2, D3 y D6.

### D9. Identity Platform
`google_identity_platform_config` (provider `google`) con:
- `sign_in.email { enabled = true, password_required = true }`;
- `anonymous` y `phone_number` deshabilitados;
- `client.permissions { disabled_user_signup = true, disabled_user_deletion = true }`;
- `authorized_domains` = `<site_id>.web.app`, `<site_id>.firebaseapp.com` y, si `allow_localhost = true` (sí en dev), `localhost`.

Identity Platform exige que el proyecto tenga facturación.

Si Firebase Authentication ya se activó en la consola, la configuración existe y crear el recurso fallaría en el apply (el plan con mocks no lo detecta). La tarea 6.2 la consulta en solo lectura y, si existe, añade el `import` en `envs/dev/imports.tf`.

### D10. IAM de proyecto
En `envs/dev`, la SA del back recibe exactamente tres `google_project_iam_member`: `roles/cloudsql.client`, `roles/cloudsql.instanceUser` y `roles/firebaseauth.admin`.
- Firebase Auth no ofrece IAM por recurso: administrar usuarios exige un rol de proyecto, y `firebaseauth.admin` es el más acotado que permite crear usuarios y generar enlaces de restablecimiento.
- Verificar ID tokens no necesita IAM (claves públicas de Google, ADR 0002).
- Las personas de D6 reciben `cloudsql.studioUser` y `cloudsql.instanceUser`.

### D11. APIs en el bootstrap
`identitytoolkit`, `sqladmin` (también la usa el connector), `servicenetworking` y `compute` (VPC y rango PSA) se añaden a `google_project_service.base`, siguiendo el patrón actual. El humano tiene que re-aplicar el bootstrap a mano antes del apply de `envs/dev`.

## Risks / Trade-offs

- [El back arranca antes de tener privilegios SQL y sus migraciones fallan] → El paso manual de D5 va justo después del apply. Hasta #27 el back no usa la BD, así que no hay impacto inmediato.
- [Identity Platform ya activado en la consola] → Comprobación en solo lectura e `import` antes de pedir el apply (D9).
- [Activar Identity Platform es un upgrade del proyecto difícil de revertir] → Se anota en el ADR 0003 y en la guía. No tiene coste hasta 50 000 MAU.
- [Cloud SQL Studio no admite la configuración de red elegida] → Verificación en la tarea 9.3. Plan B: bastión IAP en otra issue.
- [Coste fijo de Cloud SQL en dev] → `db-f1-micro`. Si hace falta, la instancia se puede parar cuando no se use (`activation_policy = "NEVER"`) en otro cambio, y entonces solo se paga el disco.
- [`db-f1-micro` no tiene SLA y tiene pocas conexiones] → Aceptable en dev. `prod` elegirá otro tier.
- [La imagen del job queda desfasada respecto a la del servicio] → Paso manual documentado; seguimiento en #27.
- [Un plan futuro que reemplace la instancia] → `deletion_protection` y guardrail de `arch/AGENTS.md`: se detiene y se reporta.
- [Rangos de la subred o de PSA solapados] → Rangos por variable en `envs/dev` (`10.10.0.0/26` para la subred, `/20` para PSA). No hay otras VPC en el proyecto.

## Migration Plan

1. Humano: re-apply de `bootstrap/` (APIs nuevas).
2. Humano: `terraform plan` de `envs/dev` y revisión. No debe haber ninguna destrucción; `turnix-dev-back` solo cambia in situ (red y variables); aparecen el alta o el import de Identity Platform, la red, la instancia, los usuarios IAM, la IAM y el job. Después, `apply`.
3. Humano: privilegios SQL iniciales desde Cloud SQL Studio (D5).
4. Humano: comprobar que el registro está desactivado (`accounts:signUp` → `ADMIN_ONLY_OPERATION`) y que Studio funciona con su usuario IAM (`SELECT 1`).
5. Vuelta atrás: revertir el commit y aplicar. La instancia no se destruye por `deletion_protection`; se retira a mano si de verdad se quiere.
