# Tasks

> **Orden**
> - `docs` (grupo 1) va primero; `arch` (grupos 2–9) depende de 1.1 y 1.2 (ADR y arquitectura con los recursos nuevos).
> - Dentro de `arch`: los grupos 2–7 son independientes entre sí; 8 depende de 2–7 y 9 depende de 8.
> - 1.3 y 1.4 (guías) pueden ir en paralelo con `arch`, pero se revisan contra el resultado del grupo 8.
> - `back/`, `front/` y `solver/` no cambian. No hay cambios en `docs/contracts/`.
>
> **Prohibido**
> - Ninguna tarea ejecuta `terraform apply`/`destroy`/`import`, `state rm/mv` ni `gcloud` que modifique recursos; como máximo `validate`, `test` y `plan`.
> - Las únicas llamadas a GCP permitidas, aparte del `plan`, son la consulta de solo lectura de 6.2 y la consulta de documentación de 9.3.
>
> **Ciclo TDD** en cada unidad de `arch`, con todos los comandos desde `arch/`:
> 1. Escribir o ampliar el `.tftest.hcl` (proveedor simulado, `command = plan`).
> 2. Ejecutar `terraform -chdir=<dir> init -backend=false && terraform -chdir=<dir> test` y ver **RED**.
> 3. Implementar.
> 4. Ejecutar el mismo comando y ver **GREEN**.

## 1. docs — Decisión y documentación

- [x] 1.1 ADR `docs/adr/0003-acceso-privado-base-de-datos.md`, con las secciones *Estado*, *Contexto*, *Decisión*, *Alternativas consideradas* y *Consecuencias*. Recoge:
  - Direct VPC egress (`PRIVATE_RANGES_ONLY`) frente al conector de VPC.
  - Cloud SQL Python Connector con autenticación IAM y sin contraseñas, frente a usuario y contraseña en Secret Manager o conexión directa por `DB_HOST`.
  - Job de administración `turnix-<env>-back-admin` y Cloud SQL Studio, frente al bastión IAP.
  - PostgreSQL 17 (19 en Preview) y `db-f1-micro` (Cloud SQL no tiene capa gratuita).
  - Nota sobre el upgrade a Identity Platform.

  Verificación: los enlaces relativos resuelven y las secciones están completas. — verificado: docs/adr/0003-acceso-privado-base-de-datos.md; enlaces resuelven (broken: 0)
- [x] 1.2 `docs/architecture.md`, enlazando el ADR 0003:
  - §2: Cloud SQL con PostgreSQL 17, red privada y autenticación IAM; Secret Manager sin credenciales de BD; job de administración.
  - §4: sustituir «acceso desde Cloud Run por conector / VPC» por Direct VPC egress + Cloud SQL Python Connector con autenticación IAM; variables `DB_INSTANCE_CONNECTION_NAME`, `DB_NAME` y `DB_USER`; SA del back con `roles/cloudsql.client`, `roles/cloudsql.instanceUser` y `roles/firebaseauth.admin`; el solver sin acceso; personas con Cloud SQL Studio.

  Verificación: `grep -n "conector / VPC" docs/architecture.md` sin resultados, ninguna mención a credenciales de BD en Secret Manager y enlaces que resuelven. — verificado: grep "conector / VPC" vacío; enlaces resuelven
- [x] 1.3 `docs/guides/first-superadmin.md`:
  - Requisitos previos con la infraestructura de #26 (deja de ser *Pendiente (#26)*).
  - El comando se ejecuta con `gcloud run jobs execute turnix-<env>-back-admin --args=…`, sin acceso del operador a la BD desde su equipo.
  - Cómo leer el enlace en Cloud Logging.
  - Se mantiene *Pendiente (#27)* para el comando.

  Verificación: los enlaces resuelven y no hay ningún dato real. — verificado: sin "Pendiente (#26)" en docs/; enlaces resuelven
- [x] 1.4 `docs/guides/deploy-dev.md`: nueva sección con los pasos manuales del humano:
  1. Re-apply del bootstrap.
  2. `plan` y `apply` de `envs/dev`.
  3. Privilegios SQL iniciales desde Cloud SQL Studio como `postgres`: contraseña fijada con `--prompt-for-password` y no guardada; `ALTER DATABASE turnix OWNER TO "turnix-dev-back@<proyecto>.iam"`; `GRANT pg_read_all_data TO "<email>"`.
  4. Comprobar `accounts:signUp` → `ADMIN_ONLY_OPERATION`.
  5. Comprobar Studio con `SELECT 1`.
  6. Actualizar la imagen del job con `gcloud run jobs update --image`.

  Verificación: los enlaces resuelven y no aparece ninguna contraseña, email ni ID real. — verificado: docs/guides/deploy-dev.md §4.4; enlaces resuelven; solo datos ficticios

## 2. arch — Bootstrap: APIs — spec `infrastructure-bootstrap`

- [x] 2.1 Bootstrap, APIs nuevas:
  - Test: ampliar `bootstrap/tests/apis.tftest.hcl` con `identitytoolkit`, `sqladmin`, `servicenetworking` y `compute`, todas con `disable_on_destroy = false`.
  - RED con `terraform -chdir=bootstrap test`.
  - Implementar: añadirlas a `google_project_service.base` en `bootstrap/main.tf`.
  - GREEN.
  - Actualizar `bootstrap/README.md` (hace falta re-apply). — test: arch/bootstrap/tests/apis.tftest.hcl (9 passed)

## 3. arch — Módulo `network` — spec `database-infrastructure` (Red privada)

- [x] 3.1 Módulo `network`:
  - Test: crear `modules/network/tests/network.tftest.hcl` con el escenario *Red de dev planificada*:
    - VPC `turnix-dev-vpc` sin subredes automáticas;
    - subred `turnix-dev-run` en `europe-southwest1` con `private_ip_google_access`;
    - dirección global `VPC_PEERING` y conexión de service networking;
    - rangos por variable;
    - región fuera de la UE rechazada.
  - RED con `terraform -chdir=modules/network test`.
  - Implementar: `main.tf`, `variables.tf`, `outputs.tf` (`network_id`, `network_name`, `subnetwork_id`, `subnetwork_name`, `private_service_connection`), `versions.tf` y `README.md`.
  - GREEN. — test: arch/modules/network/tests/network.tftest.hcl (4 passed)

## 4. arch — Módulo `database` — spec `database-infrastructure` (Cloud SQL, protección, base de datos, autenticación IAM)

- [x] 4.1 Módulo `database`:
  - Test: crear `modules/database/tests/database.tftest.hcl` con los escenarios:
    - *Instancia sin IP pública* (`POSTGRES_17`);
    - *Región fuera de la UE rechazada*;
    - *Base de datos planificada*;
    - *Flag de autenticación IAM*;
    - backups habilitados; `deletion_protection`, PITR y tier por variable; `user_labels` obligatorias;
    - usuarios IAM a partir de las entradas `iam_service_accounts` (tipo `CLOUD_IAM_SERVICE_ACCOUNT`, nombre sin `.gserviceaccount.com`) e `iam_users` (tipo `CLOUD_IAM_USER`);
    - ningún usuario `BUILT_IN` ni `password`.
  - RED con `terraform -chdir=modules/database test`.
  - Implementar (design D3–D5): flags de auditoría y `#checkov:skip` justificados en línea. Si el provider fijado admite roles de BD en `google_sql_user`, usarlos para la propiedad del back y anotarlo (design D5). Salidas: `instance_name`, `connection_name`, `private_ip_address`, `database_name`.
  - GREEN.
  - `README.md`. — test: arch/modules/database/tests/database.tftest.hcl (9 passed); `database_roles` existe pero no transfiere la propiedad: D5 sigue manual

## 5. arch — Módulo `identity` — spec `identity-platform`

- [x] 5.1 Módulo `identity`:
  - Test: crear `modules/identity/tests/identity.tftest.hcl` con los escenarios:
    - *Proveedor de email planificado*;
    - *Alta y borrado por el usuario desactivados en el plan*;
    - *Sin localhost por defecto*;
    - con `allow_localhost = true` aparece `localhost`.
  - RED con `terraform -chdir=modules/identity test`.
  - Implementar `google_identity_platform_config` (design D9).
  - GREEN.
  - `README.md`. — test: arch/modules/identity/tests/identity.tftest.hcl (5 passed)

## 6. arch — Estado de Identity Platform en dev — spec `identity-platform` (Configuración existente importada)

- [x] 6.1 Revisar que el módulo de 5.1 expone la dirección `google_identity_platform_config.this`, necesaria para el `import`. Verificación: `grep -n 'resource "google_identity_platform_config" "this"' modules/identity/main.tf`. — verificado: grep en arch/modules/identity/main.tf
- [x] 6.2 Comprobación en solo lectura del estado en `dev`. Requiere las credenciales del humano; si no están disponibles, se detiene y se pide al humano que la ejecute:

  ```bash
  curl -s -H "Authorization: Bearer $(gcloud auth print-access-token)" \
    -H "x-goog-user-project: <project_id>" \
    https://identitytoolkit.googleapis.com/admin/v2/projects/<project_id>/config
  ```

  - Si devuelve configuración: bloque `import` en `envs/dev/imports.tf` (escenario *Estado comprobado antes de pedir el apply*) y su comprobación en 8.2.
  - Si devuelve `CONFIGURATION_NOT_FOUND`: sin import.
  - El resultado va al informe, sin el ID del proyecto. — verificado: CONFIGURATION_NOT_FOUND → sin import

## 7. arch — Módulos `run-service` (ampliado) y `run-job` — specs `api-deployment` y `database-infrastructure` (Job de administración)

- [x] 7.1 Módulo `run-service` ampliado:
  - Test: ampliar `modules/run-service/tests/*.tftest.hcl`:
    - con `vpc_egress` hay `vpc_access` con red, subred y `PRIVATE_RANGES_ONLY`;
    - sin él no hay `vpc_access` (escenario *Módulo sin red por defecto*);
    - los tests existentes siguen en verde.
  - RED con `terraform -chdir=modules/run-service test`.
  - Implementar (design D7).
  - GREEN.
  - `README.md`. — test: arch/modules/run-service/tests/network.tftest.hcl (run-service 9 passed)
- [x] 7.2 Módulo `run-job`:
  - Test: crear `modules/run-job/tests/job.tftest.hcl`:
    - job `turnix-dev-back-admin` con la `service_account_email` recibida, sin crear SA;
    - `env` y `vpc_egress` como en `run-service`;
    - `max_retries = 0`;
    - etiquetas obligatorias;
    - ningún binding IAM de invocación.
  - RED con `terraform -chdir=modules/run-job test`.
  - Implementar (design D8, `lifecycle.ignore_changes` de imagen y argumentos).
  - GREEN.
  - `README.md`. — test: arch/modules/run-job/tests/job.tftest.hcl (4 passed)

## 8. arch — Composición en `envs/dev` — specs `api-deployment`, `database-infrastructure` e `identity-platform`

- [x] 8.1 Composición en `envs/dev`:
  - Test: ampliar `envs/dev/tests/dev.tftest.hcl` (con `override_resource` para emails e IP privada) con los escenarios:
    - *Protección en dev*;
    - *Usuario IAM del back*;
    - *Ninguna otra SA con acceso a la BD*;
    - *Persona autorizada* (con `db_studio_users = ["ana.perez@example.com"]` en un `run` propio);
    - *Sin personas por defecto*;
    - *Job planificado con la identidad y la red del back*;
    - *Roles de proyecto cerrados*;
    - *Variables de BD en el servicio*: `DB_INSTANCE_CONNECTION_NAME = "turnix-dev-example:europe-southwest1:turnix-dev-db"`, `DB_NAME = "turnix"`, `DB_USER = "turnix-dev-back@turnix-dev-example.iam"`, sin `DB_PASSWORD` y con `CORS_ALLOWED_ORIGINS` intacto;
    - *Salida a la VPC*;
    - *Dominios de dev*;
    - las aserciones previas siguen en verde.
  - RED con `terraform -chdir=envs/dev test`.
  - Implementar (design D10):
    - componer `module.network`, `module.database` (usuario IAM del back y `var.db_studio_users`), `module.identity` (`allow_localhost = true`) y `module.back_admin` (`run-job`);
    - pasar `vpc_egress` y las variables `DB_*` a `module.back`;
    - añadir los tres `google_project_iam_member` de la SA del back y los dos por persona de `db_studio_users`.
  - GREEN.
  - Variables nuevas (tier, rangos, PITR, `db_studio_users`) con `description` y `type`, y valores ficticios en `terraform.tfvars.example`. Ninguna salida con credenciales. — test: arch/envs/dev/tests/dev.tftest.hcl (18 passed) + bloques internos en import_test.sh
- [x] 8.2 Actualizar `envs/dev/tests/import_test.sh` e `import.tftest.hcl`:
  - nuevo recuento exacto de `Plan: N to import, M to add, 0 to change, 0 to destroy.`, con el desglose comentado;
  - import de Identity Platform si 6.2 lo requiere;
  - entradas internas de los módulos nuevos que las aserciones no ven;
  - sigue sin haber `roles/owner` ni `roles/editor`.

  Verificación: `bash envs/dev/tests/import_test.sh` con todo en `PASS`. — test: arch/envs/dev/tests/import_test.sh (todo PASS; 1 to import, 28 to add, 0 change, 0 destroy)

## 9. arch — Documentación de `arch/` y verificación final

- [x] 9.1 Documentación de `arch/`:
  - `arch/README.md` y `envs/dev/README.md`: módulos nuevos, salidas y pasos manuales, enlazando `docs/guides/deploy-dev.md`.
  - Lista de comandos de verificación de `arch/AGENTS.md`, con `modules/network`, `modules/database`, `modules/identity` y `modules/run-job`.
  - Requisito de seguridad de la SA del back en `arch/AGENTS.md`: cliente y usuario IAM de Cloud SQL, administración de usuarios de Firebase y ningún secreto de BD.

  Verificación: los enlaces relativos resuelven. — verificado: READMEs y arch/AGENTS.md actualizados
- [x] 9.2 Verificación completa desde `arch/`, todo en verde:
  - `terraform fmt -check -recursive`;
  - `init -backend=false`, `validate` y `test` en `bootstrap`, en cada módulo y en `envs/dev`;
  - `tflint --init && tflint --recursive --config "$(pwd)/.tflint.hcl"`;
  - `checkov -d .` (o `trivy config .`), sin hallazgos sin justificar;
  - `shellcheck envs/dev/tests/*.sh scripts/*.sh scripts/tests/*.sh`;
  - `bash envs/dev/tests/import_test.sh`. — verificado: fmt OK; validate/test en 10 directorios; tflint OK; checkov 59 passed / 0 failed / 8 skipped (justificados); shellcheck OK
- [x] 9.3 Plan de `dev` y comprobaciones previas al apply:
  - Confirmar en la documentación vigente de Google Cloud que Cloud SQL Studio admite instancias de solo IP privada con acceso privado a servicios y autenticación IAM (design D6). Si no, se detiene y se reporta.
  - Ejecutar `terraform -chdir=envs/dev plan -out=tfplan` con backend remoto y credenciales del humano (si no están disponibles, se piden al humano).
  - El informe resume los recursos creados, modificados y destruidos: **0 destrucciones** y `turnix-dev-back` solo con cambio in situ.
  - Sin `apply`. `tfplan` no se versiona. — verificado: plan de dev 12 to add, 1 to change (turnix-dev-back in situ), 0 to destroy; Studio con solo IP privada no confirmado en la documentación; confirmado en dev tras el apply del humano (escenario «Consulta desde la consola»: `SELECT 1` con usuario IAM)

## Workflow follow-up

- Apply por el humano según `design.md` (*Migration Plan*) y `docs/guides/deploy-dev.md`.
- #27: el back usa `cloud-sql-python-connector` con autenticación IAM y las variables `DB_*`, y `postgres:17` en `docker compose`. Su pipeline podrá actualizar también la imagen de `turnix-dev-back-admin`.
- Tras el merge de la PR: `openspec archive auth-database-infra`.
