# Tasks

> Orden: `arch` (grupos 1–6) → `docs` (grupo 7, depende de 2–5). No hay cambios de contratos en `docs/contracts/`.
> Ninguna tarea ejecuta `terraform apply`/`destroy` ni modifica recursos reales; como máximo `validate` y `plan`.
> Ciclo TDD en cada unidad: escribir test → ejecutar y ver **RED** → implementar → ejecutar y ver **GREEN**.

## 1. arch — Preparación

- [x] 1.1 Comprobar herramientas (`terraform version` ≥ 1.9, `tflint --version`, `checkov --version`, `shellcheck --version`); si falta alguna, detenerse y reportarlo. Verificación: salida de los cuatro comandos en el informe. — verificado: terraform 1.17.3, tflint 0.66.0, checkov 3.4.20, shellcheck 0.8.0, firebase 16.0.1
- [x] 1.2 Crear `arch/.gitignore` (`.terraform/`, `*.tfstate*`, `*.tfplan`, `tfplan`, `terraform.tfvars`, `backend.hcl`, `.firebase/`, `firebase.json` generado) y `arch/.tflint.hcl` con el ruleset `google`. Verificación: `git check-ignore arch/envs/dev/terraform.tfvars arch/envs/dev/backend.hcl arch/bootstrap/terraform.tfvars` los lista todos y `tflint --init` termina con éxito. — test: git check-ignore + `tflint --init` (arch/.gitignore, arch/.tflint.hcl)

## 2. arch — Bootstrap (`arch/bootstrap/`) — spec `infrastructure-bootstrap`

- [x] 2.1 Test `arch/bootstrap/tests/state_bucket.tftest.hcl` (mock provider, `command = plan`): bucket `turnix-dev-tfstate` en la región dada, versionado, `uniform_bucket_level_access = true`, `public_access_prevention = "enforced"`, `force_destroy = false` y etiquetas `app/env/component=tfstate/managed-by`. RED con `terraform -chdir=arch/bootstrap test`; implementar `versions.tf`, `variables.tf`, `main.tf`, `outputs.tf` (bucket con `lifecycle { prevent_destroy = true }`); GREEN con el mismo comando. — test: arch/bootstrap/tests/state_bucket.tftest.hcl
- [x] 2.2 Test `arch/bootstrap/tests/variables.tftest.hcl` con `expect_failures` para `region = "us-central1"` y `environment` fuera de `dev|prod`. RED → añadir `validation` en `variables.tf` → GREEN con `terraform -chdir=arch/bootstrap test`. — test: arch/bootstrap/tests/variables.tftest.hcl
- [x] 2.3 Test `arch/bootstrap/tests/apis.tftest.hcl`: se habilitan `storage`, `serviceusage`, `cloudresourcemanager`, `firebase` y `firebasehosting` con `disable_on_destroy = false`. RED → implementar `google_project_service` con `for_each` → GREEN con `terraform -chdir=arch/bootstrap test`. — test: arch/bootstrap/tests/apis.tftest.hcl
- [x] 2.4 Añadir `terraform.tfvars.example` (valores ficticios `turnix-dev-example`) y `README.md` del bootstrap (propósito, estado local, cómo aplicarlo una sola vez). Verificación: `terraform -chdir=arch/bootstrap init -backend=false && terraform -chdir=arch/bootstrap validate` en verde y revisión de que `prevent_destroy` está presente. — test: `terraform -chdir=arch/bootstrap validate`

## 3. arch — Módulo `hosting` (`arch/modules/hosting/`) — spec `web-hosting`

- [x] 3.1 Test `arch/modules/hosting/tests/site.tftest.hcl` (mock `google-beta`, `command = plan`): con `project_id = "turnix-dev-example"` y `site_id = "turnix-dev-web"` se planifican `google_firebase_project` y `google_firebase_hosting_site` con ese `site_id`, y existen las salidas `site_id` y `default_url`. RED con `terraform -chdir=arch/modules/hosting test`; implementar `versions.tf`, `variables.tf` (con `description` y `type`), `main.tf`, `outputs.tf`; GREEN. — test: arch/modules/hosting/tests/site.tftest.hcl
- [x] 3.2 Test `arch/modules/hosting/tests/variables.tftest.hcl` con `expect_failures` para `site_id = "Turnix_Dev"`. RED → `validation` con regex `^[a-z0-9-]+$` → GREEN con `terraform -chdir=arch/modules/hosting test`. — test: arch/modules/hosting/tests/variables.tftest.hcl
- [x] 3.3 `README.md` del módulo (entradas, salidas, ejemplo de uso con valores ficticios). Verificación: `terraform -chdir=arch/modules/hosting validate` en verde y el README enumera todas las variables y salidas de `variables.tf`/`outputs.tf`. — test: `terraform -chdir=arch/modules/hosting validate`

## 4. arch — Entorno `dev` (`arch/envs/dev/`) — spec `web-hosting` (depende de 3)

- [x] 4.1 Crear `versions.tf`, `providers.tf` (`google` y `google-beta` con `user_project_override = true`), `backend.tf` (`backend "gcs"` con `prefix = "envs/dev"`, sin bucket), `variables.tf` (`project_id` obligatoria sin valor por defecto, `region` con validación UE, `site_id` por defecto `turnix-dev-web`), `main.tf` (instancia `modules/hosting`) y `outputs.tf` (`site_id`, `default_url`). Verificación: `terraform -chdir=arch/envs/dev init -backend=false && terraform -chdir=arch/envs/dev validate` en verde. — test: arch/envs/dev/tests/dev.tftest.hcl
- [x] 4.2 Añadir `terraform.tfvars.example` y `backend.hcl.example` con valores ficticios y versionar `.terraform.lock.hcl`. Verificación: `git status --porcelain arch/envs/dev` no muestra `terraform.tfvars` ni `backend.hcl` reales y sí los `*.example` y el lock. — test: `git status --porcelain arch/envs/dev`
- [x] 4.3 Declarar en `arch/envs/dev` un bloque `import` de `module.hosting.google_firebase_project.this` con id `projects/${var.project_id}` (design D7), porque Firebase ya está activo en el proyecto de `dev`. Test en `arch/envs/dev/tests/dev.tftest.hcl` (o justificación si `terraform test` con mocks no admite imports) → RED → implementar → GREEN; actualizar `arch/envs/dev/README.md`. Verificación adicional: `terraform plan` real (backend local temporal fuera del repo, solo lectura) muestra `1 to import, 1 to add, 0 to destroy`. — test: arch/envs/dev/tests/import.tftest.hcl + arch/envs/dev/tests/import_test.sh; plan real: 1 to import, 1 to add, 0 to destroy

## 5. arch — Página de prueba y publicación (`arch/smoke/`) — spec `web-hosting`

- [x] 5.1 Test `arch/smoke/tests/deploy_test.sh`: (a) sin argumentos → código ≠ 0 y mensaje de uso; (b) con `PATH` sin `firebase` → código ≠ 0 y mensaje "Firebase CLI"; en ningún caso se invoca un despliegue (se usa un `firebase` falso que falla si se llama). RED con `bash arch/smoke/tests/deploy_test.sh`; implementar `arch/smoke/deploy.sh <project_id> <site_id>` (genera `firebase.json` con el `site` y ejecuta `firebase deploy --only hosting --project`); GREEN con el mismo comando y `shellcheck arch/smoke/deploy.sh arch/smoke/tests/deploy_test.sh` limpio. — test: arch/smoke/tests/deploy_test.sh
- [x] 5.2 Crear `arch/smoke/public/index.html` estático (texto `Turnix` y entorno `dev`, sin datos personales, scripts externos ni secretos) y `arch/smoke/README.md`. Verificación: `grep -q Turnix arch/smoke/public/index.html && grep -q dev arch/smoke/public/index.html`. — test: grep sobre arch/smoke/public/index.html
- [x] 5.3 Crear `arch/README.md`: guía práctica paso a paso para que una persona repita el despliegue de `dev` (requisitos, facturación activa y su cuota, credenciales con proyecto explícito, bootstrap, `envs/dev` con `init -reconfigure`, publicación, comprobación, qué hacer si un apply queda a medias, vuelta atrás), explicando qué hace cada paso y por qué, con enlace a `docs/guides/deploy-dev.md`. Verificación: cada comando citado existe/funciona sin credenciales cuando es posible y las rutas y enlaces resuelven. — test: rutas/enlaces de arch/README.md y comandos sin credenciales citados (fmt, test 8+3+5, tflint, checkov, shellcheck)

## 6. arch — Verificación de calidad (integración de 2–5)

- [x] 6.1 Ejecutar en `arch/`: `terraform fmt -check -recursive`, `terraform test` en `bootstrap` y `modules/hosting`, `validate` en las tres raíces, `tflint --recursive` y `checkov -d arch` (omisiones justificadas en línea). Verificación: todos en verde, salida resumida en el informe. — verificado: fmt, test (8+3+4), validate x3, tflint con --config, checkov 3/0/1 skip justificado, shellcheck
- [x] 6.2 (Opcional, solo si el humano facilita credenciales de `dev`) `terraform plan` de `envs/dev` y resumen de recursos a crear/modificar/destruir. Verificación: plan sin destrucciones ni reemplazos. — verificado: plan con backend local temporal sobre el proyecto de dev → `2 to add, 0 to change, 0 to destroy`; reveló que Firebase ya estaba activo (origen de la 4.3)

## 7. docs — Guía de despliegue (depende de 2–5)

- [x] 7.1 Crear `docs/guides/deploy-dev.md`: requisitos previos (herramientas, ADC con quota project, permisos), bootstrap, `init/plan/apply` de `envs/dev`, `arch/smoke/deploy.sh`, comprobación con `curl -sf https://<site_id>.web.app | grep Turnix`, vuelta atrás y qué hacer si se pierde el estado local del bootstrap. Sin IDs reales (usar `turnix-dev-example`). Verificación: todos los comandos y rutas citados existen en `arch/` y los enlaces relativos resuelven. Incluir el bloque `import` de la 4.3 (qué hace y que el plan del primer apply muestra `1 to import`). — test: comprobación de rutas/enlaces de docs/guides/deploy-dev.md y ejecución de los comandos sin credenciales citados
- [x] 7.2 Añadir a `docs/guides/deploy-dev.md` la resolución de problemas de facturación (proyecto Spark sin facturación → error 403 `billing account ... disabled` al crear el bucket; cuota de proyectos por cuenta de facturación → `Cloud billing quota exceeded`: desvincular proyectos en desuso, pedir cuota o crear otra cuenta) y la recuperación de un apply del bootstrap a medias (re-plan, no reutilizar `tfplan`). Verificación: rutas y enlaces resuelven. — test: rutas/enlaces de docs/guides/deploy-dev.md (27 enlaces)

## Workflow follow-up

- Con aprobación explícita del humano: `terraform apply` del bootstrap y de `envs/dev`, `arch/smoke/deploy.sh` y comprobación de que `https://<site_id>.web.app` responde 200 con `Turnix` (criterio de aceptación de la issue #1).
- Tras el merge de la PR en `develop`: `openspec archive gcp-static-deploy`.
