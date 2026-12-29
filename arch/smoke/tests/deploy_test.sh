#!/usr/bin/env bash
# Pruebas de arch/smoke/deploy.sh sin desplegar nada: se usa un `firebase` falso
# en un PATH controlado; la CLI real nunca se invoca.
set -uo pipefail

TESTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SMOKE_DIR="$(cd "${TESTS_DIR}/.." && pwd)"
SCRIPT="${SMOKE_DIR}/deploy.sh"
BASH_BIN="$(command -v bash)"

WORK_DIR="$(mktemp -d)"
FIREBASE_JSON="${SMOKE_DIR}/firebase.json"
FIREBASE_JSON_EXISTED=0
[[ -e "${FIREBASE_JSON}" ]] && FIREBASE_JSON_EXISTED=1

cleanup() {
  rm -rf "${WORK_DIR}"
  if [[ "${FIREBASE_JSON_EXISTED}" -eq 0 ]]; then
    rm -f "${FIREBASE_JSON}"
  fi
}
trap cleanup EXIT

failures=0
pass() { printf 'PASS: %s\n' "$1"; }
fail() { printf 'FAIL: %s\n' "$1"; failures=$((failures + 1)); }

# `firebase` falso que falla y deja constancia si alguien lo invoca.
FAILING_BIN="${WORK_DIR}/failing-bin"
mkdir -p "${FAILING_BIN}"
cat > "${FAILING_BIN}/firebase" <<STUB
#!/usr/bin/env bash
touch "${WORK_DIR}/firebase-called"
exit 97
STUB
chmod +x "${FAILING_BIN}/firebase"

# `firebase` falso que solo registra los argumentos (para el camino feliz).
RECORDING_BIN="${WORK_DIR}/recording-bin"
mkdir -p "${RECORDING_BIN}"
cat > "${RECORDING_BIN}/firebase" <<STUB
#!/usr/bin/env bash
printf '%s\n' "\$*" > "${WORK_DIR}/firebase-args"
exit 0
STUB
chmod +x "${RECORDING_BIN}/firebase"

# PATH sin ninguna herramienta: el script solo puede usar builtins de bash.
EMPTY_BIN="${WORK_DIR}/empty-bin"
mkdir -p "${EMPTY_BIN}"

if [[ ! -f "${SCRIPT}" ]]; then
  fail "existe ${SCRIPT}"
  printf '\n%d prueba(s) fallida(s)\n' "${failures}"
  exit 1
fi

# (a) Sin argumentos: código != 0, mensaje de uso y ningún despliegue.
output="$(PATH="${FAILING_BIN}:/usr/bin:/bin" "${BASH_BIN}" "${SCRIPT}" 2>&1)"
status=$?
if [[ ${status} -ne 0 ]]; then pass "(a) sin argumentos termina con código != 0"; else fail "(a) sin argumentos termina con código != 0"; fi
if [[ "${output}" == *"Uso:"* ]]; then pass "(a) muestra el mensaje de uso"; else fail "(a) muestra el mensaje de uso (salida: ${output})"; fi
if [[ ! -e "${WORK_DIR}/firebase-called" ]]; then pass "(a) no invoca firebase"; else fail "(a) no invoca firebase"; fi

# (a') Solo un argumento: igual que sin argumentos.
output="$(PATH="${FAILING_BIN}:/usr/bin:/bin" "${BASH_BIN}" "${SCRIPT}" turnix-dev-example 2>&1)"
status=$?
if [[ ${status} -ne 0 && "${output}" == *"Uso:"* ]]; then pass "(a') con un solo argumento muestra el uso y falla"; else fail "(a') con un solo argumento muestra el uso y falla"; fi
if [[ ! -e "${WORK_DIR}/firebase-called" ]]; then pass "(a') no invoca firebase"; else fail "(a') no invoca firebase"; fi

# (b) Sin Firebase CLI en el PATH: código != 0 y mensaje "Firebase CLI".
output="$(PATH="${EMPTY_BIN}" "${BASH_BIN}" "${SCRIPT}" turnix-dev-example turnix-dev-web 2>&1)"
status=$?
if [[ ${status} -ne 0 ]]; then pass "(b) sin CLI termina con código != 0"; else fail "(b) sin CLI termina con código != 0"; fi
if [[ "${output}" == *"Firebase CLI"* ]]; then pass "(b) indica que falta la Firebase CLI"; else fail "(b) indica que falta la Firebase CLI (salida: ${output})"; fi

# (c) Camino feliz con CLI falsa: genera firebase.json con el site y llama a
#     `firebase deploy --only hosting --project <id>`. No despliega nada real.
output="$(PATH="${RECORDING_BIN}:/usr/bin:/bin" "${BASH_BIN}" "${SCRIPT}" turnix-dev-example turnix-dev-web 2>&1)"
status=$?
if [[ ${status} -eq 0 ]]; then pass "(c) con CLI disponible termina con código 0"; else fail "(c) con CLI disponible termina con código 0 (salida: ${output})"; fi
args="$(cat "${WORK_DIR}/firebase-args" 2>/dev/null || true)"
if [[ "${args}" == *"deploy --only hosting --project turnix-dev-example"* ]]; then pass "(c) invoca firebase deploy --only hosting --project"; else fail "(c) invoca firebase deploy --only hosting --project (args: ${args})"; fi
if grep -q '"site": "turnix-dev-web"' "${FIREBASE_JSON}" 2>/dev/null; then pass "(c) firebase.json usa el site indicado"; else fail "(c) firebase.json usa el site indicado"; fi
if grep -q '"public": "public"' "${FIREBASE_JSON}" 2>/dev/null; then pass "(c) firebase.json publica smoke/public"; else fail "(c) firebase.json publica smoke/public"; fi

# (d) site_id inválido: falla sin invocar firebase.
rm -f "${WORK_DIR}/firebase-called"
output="$(PATH="${FAILING_BIN}:/usr/bin:/bin" "${BASH_BIN}" "${SCRIPT}" turnix-dev-example 'Turnix_Dev' 2>&1)"
status=$?
if [[ ${status} -ne 0 && ! -e "${WORK_DIR}/firebase-called" ]]; then pass "(d) site_id inválido falla sin invocar firebase"; else fail "(d) site_id inválido falla sin invocar firebase"; fi

if [[ ${failures} -gt 0 ]]; then
  printf '\n%d prueba(s) fallida(s)\n' "${failures}"
  exit 1
fi
printf '\nTodas las pruebas pasan\n'
