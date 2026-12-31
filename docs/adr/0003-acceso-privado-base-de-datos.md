# ADR 0003 — Acceso privado a la base de datos sin contraseñas

## Estado

Aceptado (diciembre 2026). Cambio de OpenSpec `auth-database-infra` (issue #26, subtarea de #24).

## Contexto

- El sistema de autenticación de #24 ([ADR 0002](0002-autorizacion-bd-servicio-en-ruta.md)) necesita una base de datos PostgreSQL para el back (usuarios, roles y pertenencias) y Firebase Auth / Identity Platform con el registro público desactivado. Hasta este cambio, el entorno `dev` no tenía red propia, ni Cloud SQL, ni configuración de Firebase Auth, y la service account del back `turnix-dev-back` no tenía ningún rol.
- La [arquitectura](../architecture.md) fija que Cloud SQL solo tiene IP privada, que el solver no ve la base de datos y que no hay servidores que mantener y todo escala a cero cuando nadie lo usa (§1). También preveía las credenciales de BD en Secret Manager y el acceso «por conector / VPC», sin concretar.
- El back se ejecuta en Cloud Run (`turnix-dev-back`) y tendrá que ejecutar comandos de administración contra la BD (p. ej. `create-superadmin`, [guía del primer superadministrador](../guides/first-superadmin.md)). Desde el equipo de una persona no hay ruta a una IP privada.
- Las personas del equipo necesitan, de forma esporádica, consultar la BD de `dev` a mano.
- Cloud SQL no tiene capa gratuita permanente: es el primer recurso de `dev` con coste fijo.

## Decisión

1. **Red privada con Direct VPC egress.**
   - Cada entorno tiene una VPC `turnix-<entorno>-vpc` sin subredes automáticas, con una subred dedicada a la salida de Cloud Run (`turnix-<entorno>-run`, `/26`) y un rango de acceso privado a servicios conectado a `servicenetworking.googleapis.com`.
   - El servicio del back y su job de administración salen a esa subred con **Direct VPC egress** de Cloud Run y `egress = "PRIVATE_RANGES_ONLY"`: solo el tráfico a IPs privadas (la instancia) va por la VPC; las APIs de Google (Cloud SQL Admin, Firebase) siguen por Internet.
2. **Cloud SQL para PostgreSQL 17, solo IP privada.**
   - Instancia `turnix-<entorno>-db` (`POSTGRES_17`, edición `ENTERPRISE`), sin IP pública, conectada a la VPC del entorno y con `ssl_mode = ENCRYPTED_ONLY`.
   - Backups automáticos, `deletion_protection = true` (también en `dev`) y PITR configurable por entorno (desactivado en `dev`).
   - Tier por variable: `db-f1-micro` en `dev` (CPU compartida, sin SLA, el más barato). Base de datos del back: `turnix`.
   - Se elige PostgreSQL 17 porque es la última versión GA en Cloud SQL; PostgreSQL 19 está en Preview. Se podrá subir con una actualización de versión mayor in situ cuando sea GA.
3. **Autenticación IAM sin contraseñas, con el Cloud SQL Python Connector.**
   - La instancia activa `cloudsql.iam_authentication = on`. El usuario de la BD del back es su propia service account, como usuario IAM `turnix-<entorno>-back@<proyecto>.iam` (el email de la SA sin `.gserviceaccount.com`).
   - El back se conecta con `cloud-sql-python-connector` por IP privada (`ip_type=PRIVATE`, `enable_iam_auth=True`): el connector obtiene certificados efímeros de la API de Cloud SQL Admin y se autentica con un token OAuth de la SA, sin contraseña.
   - El back recibe en claro `DB_INSTANCE_CONNECTION_NAME` (`<proyecto>:<región>:turnix-<entorno>-db`), `DB_NAME` (`turnix`) y `DB_USER`. No recibe ninguna contraseña.
   - Terraform solo gestiona usuarios de BD de tipo IAM. No crea contraseñas ni secretos de BD, y ninguna salida contiene credenciales. Secret Manager no guarda credenciales de BD.
   - Roles de proyecto de la SA del back, exactamente: `roles/cloudsql.client` y `roles/cloudsql.instanceUser` (conexión con autenticación IAM) y `roles/firebaseauth.admin` (crear cuentas y enlaces de contraseña con el Admin SDK, ADR 0002). Ninguna otra service account (en particular, la del solver y las de despliegue) recibe acceso a Cloud SQL.
4. **Job de administración `turnix-<entorno>-back-admin`.**
   - Cloud Run job con la service account, la salida a la VPC y la configuración de BD del servicio del back. No crea service account propia ni tiene bindings de invocación: lo ejecuta quien tenga `run.jobs.run` en el proyecto, y para ejecutarlo con argumentos propios (`--args`) hace falta además `run.jobs.runWithOverrides`.
   - El operador ejecuta comandos del back con `gcloud run jobs execute turnix-<entorno>-back-admin --args=<comando>`. El comando corre dentro de la VPC y su salida queda en Cloud Logging; el operador no se conecta a la BD desde su equipo.
   - `max_retries = 0` (un comando de administración no se reintenta solo). Terraform ignora la imagen y los argumentos; hasta que el pipeline del back lo haga, la imagen se actualiza a mano con `gcloud run jobs update --image`.
5. **Consultas manuales con Cloud SQL Studio.**
   - Las personas autorizadas se indican en la variable `db_studio_users` (emails que solo viven en el `terraform.tfvars` no versionado). Cada una recibe un usuario de BD de tipo `CLOUD_IAM_USER` y los roles `roles/cloudsql.studioUser` y `roles/cloudsql.instanceUser`, y consulta la BD desde el editor SQL de la consola, sin VM, túneles ni contraseñas.
   - Los privilegios SQL iniciales (propiedad de la BD `turnix` para el usuario IAM del back y `pg_read_all_data` para las personas) se conceden una sola vez a mano, como `postgres` desde Cloud SQL Studio, con una contraseña que no se guarda en ningún sitio versionado ([guía de despliegue en `dev`, §4.4](../guides/deploy-dev.md#44-autenticación-y-base-de-datos-pasos-manuales)).
6. **Firebase Auth / Identity Platform.** Inicio de sesión solo con email y contraseña, registro y borrado de cuenta por el usuario desactivados (`disabled_user_signup`, `disabled_user_deletion`) y dominios autorizados del site de Firebase Hosting del entorno (más `localhost` en `dev`). Si la configuración ya existe en el proyecto, se importa.

## Alternativas consideradas

- **Serverless VPC Access connector** en lugar de Direct VPC egress. Tiene instancias siempre encendidas con coste fijo y es un recurso más que mantener, en contra de «escalar a cero». Descartada.
- **Usuario y contraseña de BD con el secreto en Secret Manager** (lo previsto inicialmente). Habría una credencial que custodiar y rotar, y la contraseña tendría que crearse fuera de Terraform para no dejarla en el estado. Con autenticación IAM no existe ninguna credencial. Descartada.
- **Conexión directa a la IP privada con `DB_HOST`**, sin el connector. Sin el connector no hay autenticación IAM ni TLS gestionado. Descartada.
- **Bastión e2-micro con IAP y Cloud SQL Auth Proxy** para que las personas y los comandos de administración lleguen a la BD. Tiene coste fijo y añade superficie de red para un uso esporádico; además, ejecutar los comandos en local obliga a abrir una ruta a la red privada. Se sustituye por el job de administración y Cloud SQL Studio. Queda para otra issue si hace falta `psql` o un cliente de escritorio.
- **Tier con más recursos o prueba gratuita de Cloud SQL.** No hay capa gratuita permanente, y la prueba de 30 días (Enterprise Plus, sin backups) no encaja con Terraform ni con los backups. Se elige `db-f1-micro` en `dev`; `prod` elegirá otro tier.

## Consecuencias

- **Positivas**
  - **Ninguna contraseña de BD para el back**, ni en el estado de Terraform ni fuera de él: no hay nada que rotar ni que pueda filtrarse. El acceso se concede y se retira con IAM.
  - La BD solo es accesible por la red privada y solo desde la identidad del back (servicio y job) y las personas autorizadas. El solver sigue sin acceso.
  - Sin recursos de red siempre encendidos: Direct VPC egress no añade coste fijo.
  - Los comandos de administración se ejecutan dentro de la VPC con la identidad del back y quedan registrados en Cloud Logging.
- **Negativas / a vigilar**
  - **Coste fijo de Cloud SQL** en `dev` (pocos euros al mes con `db-f1-micro`). Si hace falta, la instancia se puede parar cuando no se use (`activation_policy = "NEVER"`) en otro cambio.
  - `db-f1-micro` no tiene SLA y admite pocas conexiones: aceptable en `dev`, no en `prod`.
  - **Paso manual único** tras el primer `apply`: los privilegios SQL iniciales. Hasta concederlos, las migraciones del back fallan.
  - La imagen del job de administración se actualiza a mano y puede quedar desfasada respecto a la del servicio hasta que el pipeline del back la actualice (#27 u otra issue).
  - **Upgrade a Identity Platform**: configurar Firebase Auth con Terraform activa Identity Platform en el proyecto, un upgrade difícil de revertir. Exige facturación y no tiene coste hasta 50 000 usuarios activos al mes.
  - En local, los tests de integración del back siguen usando PostgreSQL en Docker con usuario y contraseña de prueba, sin el connector; el back debe usar `postgres:17` en su `docker compose` para coincidir con la instancia (#27).
  - El back añadirá la dependencia `cloud-sql-python-connector` (#27).
