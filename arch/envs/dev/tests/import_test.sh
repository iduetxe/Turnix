#!/usr/bin/env bash
# Comprueba (con mock providers, sin credenciales) que el plan de envs/dev importa
# el proyecto Firebase existente en lugar de crearlo (design D7). `terraform test`
# no expone la acción planificada a las aserciones, así que se valida la salida
# -verbose de tests/import.tftest.hcl.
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
# Altas: site de hosting + identidad de despliegue (pool, proveedor, SA, binding
# workloadIdentityUser y 2 roles de proyecto). Ningún cambio ni destrucción.
check 'Plan: 1 to import, 11 to add, 0 to change, 0 to destroy.' "plan: 1 import, 11 altas, 0 cambios, 0 destrucciones"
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
