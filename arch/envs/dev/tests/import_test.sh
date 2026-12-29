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
check 'Plan: 1 to import, 7 to add, 0 to change, 0 to destroy.' "plan: 1 import, 7 altas, 0 cambios, 0 destrucciones"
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

if [[ ${failures} -gt 0 ]]; then
  printf '\n%d prueba(s) fallida(s)\n' "${failures}"
  exit 1
fi
printf '\nTodas las pruebas pasan\n'
