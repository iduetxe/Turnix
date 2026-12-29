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
check 'Plan: 1 to import, 1 to add, 0 to change, 0 to destroy.' "plan: 1 import, 1 alta, 0 cambios, 0 destrucciones"
if [[ "${output}" == *'google_firebase_project.this will be created'* ]]; then
  printf 'FAIL: el proyecto Firebase no se crea\n'
  failures=$((failures + 1))
else
  printf 'PASS: el proyecto Firebase no se crea\n'
fi

if [[ ${failures} -gt 0 ]]; then
  printf '\n%d prueba(s) fallida(s)\n' "${failures}"
  exit 1
fi
printf '\nTodas las pruebas pasan\n'
