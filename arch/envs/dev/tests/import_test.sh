#!/usr/bin/env bash
# Comprueba (con mock providers, sin credenciales) que el plan de envs/dev importa
# el proyecto Firebase existente en lugar de crearlo (design D7). `terraform test`
# no expone la acción planificada a las aserciones, así que se valida la salida
# -verbose de tests/import.tftest.hcl. También comprueba ahí los recursos internos
# de module.ci_identity y module.back y los bindings de la SA de despliegue del back,
# y los de los módulos de auth-database-infra (network, database, identity y
# back_admin), la IAM de proyecto de la SA del back y las variables DB_* del back.
set -uo pipefail

ENV_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

output="$(terraform -chdir="${ENV_DIR}" test -no-color -verbose \
  -filter=tests/import.tftest.hcl 2>&1)"
status=$?

failures=0
check() {
  if [[ "${output}" == *"$1"* ]]; then
    printf 'PASS: %s\n' "$2"
  else
    printf 'FAIL: %s\n' "$2"
    failures=$((failures + 1))
  fi
}

if [[ ${status} -eq 0 ]]; then printf 'PASS: terraform test termina con éxito\n'; else printf 'FAIL: terraform test termina con éxito\n'; failures=$((failures + 1)); fi
check 'module.hosting.google_firebase_project.this will be imported' "el proyecto Firebase se importa"
# Altas (29):
# - 16 previas: site de hosting + identidad de despliegue del front (pool,
#   proveedor, SA, binding workloadIdentityUser y 2 roles de proyecto) + back
#   (repositorio, SA, servicio y binding público) + identidad de despliegue del back
#   (SA, binding workloadIdentityUser y 3 roles de recurso);
# - 12 de auth-database-infra: Identity Platform (1) + red (VPC, subred, rango PSA y
#   conexión de service networking: 4) + BD (instancia, base de datos y usuario IAM
#   del back: 3) + job de administración (1) + roles de proyecto de la SA del back (3);
# - 1 de front-auth: app web de Firebase del front (design D11).
# Identity Platform se crea (no se importa): la comprobación en solo lectura del
# proyecto (tarea 6.2) decide si hace falta un import en imports.tf.
# Ningún cambio ni destrucción.
check 'Plan: 1 to import, 29 to add, 0 to change, 0 to destroy.' "plan: 1 import, 29 altas, 0 cambios, 0 destrucciones"
if [[ "${output}" == *'google_firebase_project.this will be created'* ]]; then
  printf 'FAIL: el proyecto Firebase no se crea\n'
  failures=$((failures + 1))
else
  printf 'PASS: el proyecto Firebase no se crea\n'
fi

# Spec continuous-delivery: entradas de module.ci_identity en dev (las aserciones
# de terraform test no ven recursos internos de un módulo). Se compara con los
# espacios colapsados para no depender de la alineación del plan.
flat="$(tr -s ' ' <<<"${output}")"
check_flat() {
  if [[ "${flat}" == *"$1"* ]]; then
    printf 'PASS: %s\n' "$2"
  else
    printf 'FAIL: %s\n' "$2"
    failures=$((failures + 1))
  fi
}
check_flat 'workload_identity_pool_id = "turnix-dev-github"' "ci_identity: pool turnix-dev-github (environment = dev)"
check_flat 'account_id = "turnix-dev-front-deploy"' "ci_identity: SA turnix-dev-front-deploy"
check 'module.ci_identity.google_service_account.back_deploy will be created' "ci_identity: SA de despliegue del back"
check_flat 'account_id = "turnix-dev-back-deploy"' "ci_identity: SA turnix-dev-back-deploy"
check 'module.ci_identity.google_service_account_iam_member.back_deploy_workload_identity_user will be created' "ci_identity: binding workloadIdentityUser de la SA del back"
check_flat 'attribute_condition = "assertion.repository_id == \"123456789\" && assertion.ref == \"refs/heads/main\""' "ci_identity: repository_id de la variable y ref refs/heads/main"

# Spec api-deployment (design D8 de back-skeleton): back en Cloud Run.
check 'module.registry.google_artifact_registry_repository.this will be created' "registry: repositorio de imágenes"
check_flat 'repository_id = "turnix-dev-images"' "registry: turnix-dev-images"
check_flat 'format = "DOCKER"' "registry: formato DOCKER"
check 'module.back.google_service_account.this will be created' "back: service account"
check_flat 'account_id = "turnix-dev-back"' "back: SA turnix-dev-back"
check 'module.back.google_cloud_run_v2_service.this will be created' "back: servicio Cloud Run"
check_flat 'name = "turnix-dev-back"' "back: servicio turnix-dev-back"
check_flat 'location = "europe-southwest1"' "back: región europe-southwest1"
check_flat 'ingress = "INGRESS_TRAFFIC_ALL"' "back: ingress all"
# name y value del bloque env están en líneas distintas: se comparan en una sola línea.
oneline="$(tr -s ' \n' '  ' <<<"${output}")"
if [[ "${oneline}" == *'+ name = "CORS_ALLOWED_ORIGINS" + value = "https://turnix-dev-web.web.app,https://turnix-dev-web.firebaseapp.com"'* ]]; then
  printf 'PASS: %s\n' "back: CORS_ALLOWED_ORIGINS con los dominios del site"
else
  printf 'FAIL: %s\n' "back: CORS_ALLOWED_ORIGINS con los dominios del site"
  failures=$((failures + 1))
fi
check_flat 'path = "/health"' "back: sonda de vida en /health"
check_flat 'min_instance_count = 0' "back: escala a cero"
check_flat 'max_instance_count = 2' "back: máximo 2 instancias"
check_flat 'deletion_protection = false' "back: sin protección de borrado en dev"
check 'module.back.google_cloud_run_v2_service_iam_member.public[0] will be created' "back: binding público"
check_flat 'member = "allUsers"' "back: allUsers"
check_flat 'role = "roles/run.invoker"' "back: roles/run.invoker"

# Spec continuous-delivery (design D3 de back-deploy-pipeline): roles de recurso de
# la SA de despliegue del back.
check 'google_artifact_registry_repository_iam_member.back_deploy_writer will be created' "back_deploy: binding sobre el repositorio de imágenes"
check_flat 'role = "roles/artifactregistry.writer"' "back_deploy: roles/artifactregistry.writer"
check 'google_cloud_run_v2_service_iam_member.back_deploy_developer will be created' "back_deploy: binding sobre el servicio del back"
check_flat 'role = "roles/run.developer"' "back_deploy: roles/run.developer"
check 'google_service_account_iam_member.back_deploy_act_as will be created' "back_deploy: binding sobre la SA de ejecución del back"
check_flat 'role = "roles/iam.serviceAccountUser"' "back_deploy: roles/iam.serviceAccountUser"

# Bloque de un recurso en el plan (desde "# <dirección> will be ..." hasta el cierre
# de su "resource"), con los espacios colapsados en una sola línea, para comprobar
# atributos de un recurso concreto sin confundirlos con los de otros.
block() {
  awk -v addr="# $1 will be" '
    index($0, addr) { inside = 1 }
    inside { print }
    inside && /^    }$/ { exit }
  ' <<<"${output}" | tr -s ' \n' '  '
}
check_block() {
  local addr="$1" needle="$2" label="$3" text
  text="$(block "${addr}")"
  if [[ -n "${text}" && "${text}" == *"${needle}"* ]]; then
    printf 'PASS: %s\n' "${label}"
  else
    printf 'FAIL: %s\n' "${label}"
    failures=$((failures + 1))
  fi
}
check_not_block() {
  local addr="$1" needle="$2" label="$3" text
  text="$(block "${addr}")"
  if [[ -n "${text}" && "${text}" != *"${needle}"* ]]; then
    printf 'PASS: %s\n' "${label}"
  else
    printf 'FAIL: %s\n' "${label}"
    failures=$((failures + 1))
  fi
}
check_absent() {
  if [[ "${output}" == *"$1"* ]]; then
    printf 'FAIL: %s\n' "$2"
    failures=$((failures + 1))
  else
    printf 'PASS: %s\n' "$2"
  fi
}

# Spec identity-platform (design D9 de auth-database-infra).
idp='module.identity.google_identity_platform_config.this'
check "${idp} will be created" "identity: configuración de Identity Platform"
check_block "${idp}" '+ email { + enabled = true + password_required = true }' "identity: email y contraseña"
check_block "${idp}" '+ anonymous { + enabled = false }' "identity: anónimo deshabilitado"
check_block "${idp}" '+ phone_number { + enabled = false }' "identity: teléfono deshabilitado"
check_block "${idp}" '+ disabled_user_deletion = true + disabled_user_signup = true' "identity: alta y borrado por el usuario desactivados"
check_block "${idp}" '+ authorized_domains = [ + "turnix-dev-web.web.app", + "turnix-dev-web.firebaseapp.com", + "localhost", ]' "identity: dominios del site y localhost"

# Spec identity-platform, "App web de Firebase del entorno" (design D11 de
# front-auth): app web del front y salidas para las variables FIREBASE_* de GitHub.
# El authDomain se lee en el apply (la configuración depende de la app por crear),
# así que su salida solo se puede comprobar aquí, en el plan.
webapp='module.hosting.google_firebase_web_app.this'
check "${webapp} will be created" "hosting: app web de Firebase"
check_block "${webapp}" '+ deletion_policy = "ABANDON"' "hosting: app web con deletion_policy ABANDON"
check_block "${webapp}" '+ display_name = "turnix-dev-web"' "hosting: app web turnix-dev-web"
check_block "${webapp}" '+ project = "turnix-dev-example"' "hosting: app web en turnix-dev-example"
check_flat '+ firebase_api_key = (sensitive value)' "salida firebase_api_key sensible"
check_flat '+ firebase_auth_domain = (known after apply)' "salida firebase_auth_domain"

# Spec database-infrastructure, "Red privada del entorno" (design D2).
check_block 'module.network.google_compute_network.this' '+ auto_create_subnetworks = false' "network: VPC sin subredes automáticas"
check_block 'module.network.google_compute_network.this' '+ name = "turnix-dev-vpc"' "network: VPC turnix-dev-vpc"
check_block 'module.network.google_compute_subnetwork.run' '+ ip_cidr_range = "10.10.0.0/26"' "network: subred 10.10.0.0/26"
check_block 'module.network.google_compute_subnetwork.run' '+ private_ip_google_access = true' "network: private_ip_google_access"
check_block 'module.network.google_compute_subnetwork.run' '+ region = "europe-southwest1"' "network: subred en europe-southwest1"
check_block 'module.network.google_compute_global_address.private_service' '+ purpose = "VPC_PEERING"' "network: rango PSA VPC_PEERING"
check_block 'module.network.google_compute_global_address.private_service' '+ prefix_length = 20' "network: rango PSA /20"
check_block 'module.network.google_service_networking_connection.private_service' '+ service = "servicenetworking.googleapis.com"' "network: conexión de service networking"

# Spec database-infrastructure, "Cloud SQL solo con IP privada" y "Protección en
# dev" (design D4).
db='module.database.google_sql_database_instance.this'
check_block "${db}" '+ name = "turnix-dev-db"' "database: instancia turnix-dev-db"
check_block "${db}" '+ database_version = "POSTGRES_17"' "database: POSTGRES_17"
check_block "${db}" '+ deletion_protection = true' "database: deletion_protection en dev"
check_block "${db}" '+ deletion_protection_enabled = true' "database: protección de borrado en la API"
check_block "${db}" '+ tier = "db-f1-micro"' "database: tier db-f1-micro"
check_block "${db}" '+ enabled = true + point_in_time_recovery_enabled = false' "database: backups habilitados, PITR desactivado en dev"
check_block "${db}" '+ ipv4_enabled = false' "database: sin IP pública"
check_block "${db}" '+ ssl_mode = "ENCRYPTED_ONLY"' "database: solo conexiones cifradas"
check_block "${db}" '+ name = "cloudsql.iam_authentication" + value = "on"' "database: autenticación IAM"
check_not_block "${db}" '+ root_password ' "database: sin contraseña de root"
check_block 'module.database.google_sql_database.this' '+ name = "turnix"' "database: base de datos turnix"

# Spec database-infrastructure, "Usuario IAM del back" (design D3).
check_block 'module.database.google_sql_user.service_account["back"]' '+ name = "turnix-dev-back@turnix-dev-example.iam"' "database: usuario IAM de la SA del back"
check_block 'module.database.google_sql_user.service_account["back"]' '+ type = "CLOUD_IAM_SERVICE_ACCOUNT"' "database: tipo CLOUD_IAM_SERVICE_ACCOUNT"
check_not_block 'module.database.google_sql_user.service_account["back"]' '+ password ' "database: usuario del back sin contraseña"
check_absent 'BUILT_IN' "database: ningún usuario BUILT_IN"
check_absent 'google_sql_user.person' "database: ninguna persona por defecto"
check_absent 'google_secret_manager' "ningún recurso de Secret Manager"

# Spec api-deployment, "Variables de BD en el servicio" y "Salida a la VPC"
# (design D2, D3 y D7).
back='module.back.google_cloud_run_v2_service.this'
check_block "${back}" '+ name = "DB_INSTANCE_CONNECTION_NAME" + value = "turnix-dev-example:europe-southwest1:turnix-dev-db"' "back: DB_INSTANCE_CONNECTION_NAME"
check_block "${back}" '+ name = "DB_NAME" + value = "turnix"' "back: DB_NAME"
check_block "${back}" '+ name = "DB_USER" + value = "turnix-dev-back@turnix-dev-example.iam"' "back: DB_USER"
check_block "${back}" '+ name = "CORS_ALLOWED_ORIGINS" + value = "https://turnix-dev-web.web.app,https://turnix-dev-web.firebaseapp.com"' "back: CORS_ALLOWED_ORIGINS intacto"
check_not_block "${back}" 'DB_PASSWORD' "back: sin DB_PASSWORD"
check_not_block "${back}" 'value_source' "back: sin variables desde secretos"
check_block "${back}" '+ vpc_access { + egress = "PRIVATE_RANGES_ONLY" + network_interfaces { + network = "turnix-dev-vpc" + subnetwork = "turnix-dev-run" } }' "back: Direct VPC egress a turnix-dev-vpc/turnix-dev-run"
check_block "${back}" '+ deletion_protection = false' "back: sin protección de borrado en dev (sin cambios)"

# Spec database-infrastructure, "Job planificado con la identidad y la red del back"
# (design D8).
job='module.back_admin.google_cloud_run_v2_job.this'
check "${job} will be created" "back_admin: job de administración"
check_block "${job}" '+ name = "turnix-dev-back-admin"' "back_admin: job turnix-dev-back-admin"
check_block "${job}" '+ location = "europe-southwest1"' "back_admin: región europe-southwest1"
check_block "${job}" '+ service_account = "turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"' "back_admin: SA del back"
check_block "${job}" '+ max_retries = 0' "back_admin: sin reintentos"
check_block "${job}" '+ name = "DB_INSTANCE_CONNECTION_NAME" + value = "turnix-dev-example:europe-southwest1:turnix-dev-db"' "back_admin: DB_INSTANCE_CONNECTION_NAME"
check_block "${job}" '+ name = "DB_NAME" + value = "turnix"' "back_admin: DB_NAME"
check_block "${job}" '+ name = "DB_USER" + value = "turnix-dev-back@turnix-dev-example.iam"' "back_admin: DB_USER"
check_block "${job}" '+ vpc_access { + egress = "PRIVATE_RANGES_ONLY" + network_interfaces { + network = "turnix-dev-vpc" + subnetwork = "turnix-dev-run" } }' "back_admin: Direct VPC egress a turnix-dev-vpc/turnix-dev-run"
check_block "${job}" '+ "component" = "back-admin"' "back_admin: etiquetas"
check_absent 'module.back_admin.google_service_account' "back_admin: no crea service account"
check_absent 'google_cloud_run_v2_job_iam' "back_admin: ningún binding IAM de invocación"

# Spec api-deployment, "Roles de proyecto cerrados", y database-infrastructure,
# "Ninguna otra SA con acceso a la BD" (design D10).
for role in roles/cloudsql.client roles/cloudsql.instanceUser roles/firebaseauth.admin; do
  check_block "google_project_iam_member.back[\"${role}\"]" '+ member = "serviceAccount:turnix-dev-back@turnix-dev-example.iam.gserviceaccount.com"' "back: ${role} para la SA del back"
done
for role in roles/cloudsql.client roles/cloudsql.instanceUser; do
  n="$(grep -c "+ role *= \"${role}\"" <<<"${output}")"
  if [[ "${n}" -eq 1 ]]; then
    printf 'PASS: %s\n' "${role} solo para la SA del back"
  else
    printf 'FAIL: %s (%s bindings)\n' "${role} solo para la SA del back" "${n}"
    failures=$((failures + 1))
  fi
done
check_absent 'member = "user:' "ningún binding con miembro user: por defecto"

if [[ "${output}" == *'roles/owner'* || "${output}" == *'roles/editor'* ]]; then
  printf 'FAIL: ningún rol primitivo (owner/editor)\n'
  failures=$((failures + 1))
else
  printf 'PASS: ningún rol primitivo (owner/editor)\n'
fi

if [[ ${failures} -gt 0 ]]; then
  printf '\n%d prueba(s) fallida(s)\n' "${failures}"
  exit 1
fi
printf '\nTodas las pruebas pasan\n'
