# Proposal

Issue: [#26 — Autenticación (arch): Firebase Auth sin registro público y Cloud SQL](https://github.com/iduetxe/Turnix/issues/26), subtarea de [#24](https://github.com/iduetxe/Turnix/issues/24). Decisión de autorización: [ADR 0002](../../../docs/adr/0002-autorizacion-bd-servicio-en-ruta.md).

## Why

El sistema de autenticación de #24 necesita infraestructura que hoy no existe en `arch/`: el back (#27) tiene que guardar usuarios en PostgreSQL y crear cuentas con el Admin SDK de Firebase, y el front (#28) tiene que iniciar sesión con email y contraseña sin que nadie pueda registrarse por su cuenta. No hay VPC, ni Cloud SQL, ni configuración de Firebase Auth, y la service account del back no tiene ningún permiso. Sin esta base, back y front pueden implementarse y probarse en local, pero no desplegarse en `dev`.

Cubre PRD §3 (roles; no existe el autorregistro) y §6 (control de acceso por roles y aislamiento de datos), y las capas *Base de datos* y *Autenticación* de `docs/architecture.md` §2 y §4.

## What Changes

- **Firebase Auth / Identity Platform en `dev`**: proveedor de email y contraseña habilitado, **registro público desactivado** (nadie puede crear una cuenta directamente contra Firebase) y dominios autorizados del site de Firebase Hosting (más `localhost` en `dev`). Si la configuración ya existe en el proyecto, se importa en lugar de crearla.
- **Red privada**: VPC y subred del entorno con acceso privado a servicios (private service access) para Cloud SQL. El back sale a la VPC con **Direct VPC egress** de Cloud Run, sin conector de VPC.
- **Cloud SQL para PostgreSQL 17** con **solo IP privada**, conexiones cifradas, backups automáticos, protección contra borrado, autenticación IAM de base de datos activada y la base de datos del back.
- **Sin contraseñas de BD**: el back se conecta con el **Cloud SQL Python Connector** (IP privada) y **autenticación IAM**: su service account es el usuario de la BD. No hay credenciales que guardar, así que no se crea ningún secreto (el criterio de la issue «credenciales solo en Secret Manager» se cumple de forma más estricta: no existen credenciales). El back recibe `DB_INSTANCE_CONNECTION_NAME`, `DB_NAME` y `DB_USER` en claro.
- **Permisos mínimos de la service account del back** (`turnix-dev-back`): cliente y usuario IAM de Cloud SQL y administración de usuarios de Firebase Auth (crear cuentas y generar enlaces de contraseña). Verificar ID tokens no necesita permisos. El solver sigue sin acceso a la BD.
- **Job de administración `turnix-dev-back-admin`** (Cloud Run job): misma imagen, service account, red y configuración que el back, para que un operador ejecute comandos del back contra la BD privada (p. ej. `create-superadmin` de #27) con `gcloud run jobs execute`, sin abrir la red.
- **Consultas manuales con Cloud SQL Studio**: las personas indicadas por variable (emails fuera del repositorio) tienen un usuario IAM en la BD y los roles para usar el editor SQL de la consola, sin VM ni túneles. Los privilegios SQL iniciales (propiedad de la BD para el back y lectura para las personas) se conceden una vez a mano con un procedimiento documentado.
- **APIs del proyecto**: el bootstrap habilita además Identity Toolkit, Cloud SQL Admin, Service Networking y Compute.
- **Documentación**: ADR 0003 (acceso a la BD privada: Direct VPC egress, Cloud SQL Python Connector con autenticación IAM, job de administración y Cloud SQL Studio), `docs/architecture.md` (red, variables `DB_*`, autenticación IAM, job), guía del primer superadministrador y guía de despliegue en `dev` (pasos manuales).
- Ningún `terraform apply`: el cambio se verifica con `fmt`, `validate`, `test`, `tflint`, `checkov` y `plan` de `dev`; el apply lo aprueba y ejecuta el humano.

## Capabilities

### New Capabilities
- `identity-platform`: configuración de Firebase Auth / Identity Platform por entorno (proveedores de inicio de sesión, registro público desactivado, dominios autorizados).
- `database-infrastructure`: red privada, instancia Cloud SQL, base de datos, autenticación IAM sin contraseñas, acceso de la identidad del back (servicio y job de administración) y de las personas autorizadas (Cloud SQL Studio), y exclusión del solver.

### Modified Capabilities
- `api-deployment`: la service account del back pasa de "sin roles de proyecto" a una lista cerrada de roles mínimos; el servicio del back recibe la configuración de la BD (sin contraseña) y sale a la VPC.
- `infrastructure-bootstrap`: la lista de APIs base se amplía con las que necesitan Firebase Auth, Cloud SQL y la red privada.

## Impact

- **Carpetas**: `arch/` (bootstrap, módulos nuevos `network`, `database`, `identity` y `run-job`, módulo `run-service`, `envs/dev`, READMEs y `AGENTS.md`) y `docs/` (ADR 0003, `architecture.md`, `guides/first-superadmin.md`, `guides/deploy-dev.md`). `back/`, `front/` y `solver/` no cambian.
- **Contratos**: no cambia ningún contrato de `docs/contracts/`. Los nombres de las variables `DB_*` son el acuerdo entre `arch` y `back` (#27) y se documentan en `docs/architecture.md`.
- **Dependencias**: ninguna nueva en `arch/` (providers `google` y `google-beta` ya fijados, `~> 8.12`). El back (#27) añadirá `cloud-sql-python-connector` (lo justificará en su propio cambio) y usará `postgres:17` en su `docker compose` para coincidir con la instancia.
- **Coste**: Cloud SQL es el primer recurso de `dev` con coste fijo (tier más barato, `db-f1-micro`: CPU compartida, pocos € al mes; Cloud SQL no tiene capa gratuita permanente). Identity Platform no tiene coste hasta 50 000 usuarios activos al mes.
- **Operación manual** (humano, con aprobación): re-apply del bootstrap por las APIs nuevas, apply de `envs/dev`, concesión única de privilegios SQL desde Cloud SQL Studio y actualización de la imagen del job hasta que el pipeline del back lo haga.
- **Fuera de alcance**: implementación del back (conexión, migraciones, `create-superadmin`) y del front (#27, #28); entorno `prod` (aún no existe); acceso con `psql` o clientes de escritorio (bastión con IAP); que `deploy-back.sh` / `deploy-back.yml` actualicen también la imagen del job (se propondrá en #27 o en otra issue); Row-Level Security.
