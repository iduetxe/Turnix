#!/usr/bin/env bash
# Tests de .github/scripts/verify-back.sh (spec continuous-delivery, "Verificación
# del back tras publicar"; design D4 de back-deploy-pipeline) con un curl falso
# en un PATH controlado.
#
# Uso: bash .github/tests/verify_back_test.sh
#
# El curl falso responde según variables de entorno:
#   FAKE_HEALTH_CODE    código HTTP de /health (por defecto 200)
#   FAKE_PING_CODE      código HTTP de /api/v1/ping (por defecto 200)
#   FAKE_PING_VERSIONS  versiones devueltas por ping, separadas por espacios, una
#                       por petición; la última se repite (por defecto 0.3.0-3f2c1ab)
#   FAKE_PING_BODY      cuerpo literal de ping (sustituye a FAKE_PING_VERSIONS)
# y registra cada URL pedida en $FAKE_LOG.
set -euo pipefail

tests_dir="$(cd "${BASH_SOURCE[0]%/*}" && pwd)"
script="$tests_dir/../scripts/verify-back.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT

fake_bin="$work_dir/bin"
mkdir -p "$fake_bin"

cat >"$fake_bin/curl" <<'FAKE'
#!/usr/bin/env bash
# curl falso: entiende -o <fichero>, -w <formato> y la URL (último argumento).
set -euo pipefail
out=""
url=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    -w|--max-time|--connect-timeout) shift 2 ;;
    -*) shift ;;
    *) url="$1"; shift ;;
  esac
done
printf '%s\n' "$url" >>"$FAKE_LOG"
case "$url" in
  */health)
    code="${FAKE_HEALTH_CODE:-200}"
    body='{"status":"ok"}'
    ;;
  */api/v1/ping)
    code="${FAKE_PING_CODE:-200}"
    read -r -a versions <<<"${FAKE_PING_VERSIONS:-0.3.0-3f2c1ab}"
    n="$(grep -c '/api/v1/ping$' "$FAKE_LOG")"
    idx=$((n - 1))
    if ((idx >= ${#versions[@]})); then idx=$((${#versions[@]} - 1)); fi
    if [[ -n "${FAKE_PING_BODY:-}" ]]; then
      body="$FAKE_PING_BODY"
    else
      body="$(printf '{"message":"pong","version":"%s"}' "${versions[$idx]}")"
    fi
    ;;
  *)
    code=404
    body='{"detail":"Not Found"}'
    ;;
esac
if [[ -n "$out" ]]; then
  printf '%s' "$body" >"$out"
fi
printf '%s' "$code"
FAKE
chmod +x "$fake_bin/curl"

failures=0
passes=0
base="https://turnix-dev-back-abc123-no.a.run.app"

# Ejecuta el script con el PATH controlado (curl falso primero) y sin esperas
# entre reintentos. Deja la salida combinada en $output y el código en $status.
run_script() {
  : >"$work_dir/calls.log"
  set +e
  output="$(FAKE_LOG="$work_dir/calls.log" PATH="$fake_bin:$PATH" \
    VERIFY_BACK_ATTEMPTS=3 VERIFY_BACK_DELAY=0 \
    bash "$script" "$@" 2>&1)"
  status=$?
  set -e
}

pass() {
  passes=$((passes + 1))
  printf 'ok   - %s\n' "$1"
}

fail() {
  failures=$((failures + 1))
  printf 'FAIL - %s\n' "$1"
  printf '       salida: %s\n' "$output"
}

assert_status_zero() {
  if [[ "$status" -eq 0 ]]; then pass "$1"; else fail "$1 (código $status)"; fi
}

assert_status_nonzero() {
  if [[ "$status" -ne 0 ]]; then pass "$1"; else fail "$1 (código 0)"; fi
}

assert_output_contains() {
  if [[ "$output" == *"$2"* ]]; then pass "$1"; else fail "$1 (falta '$2')"; fi
}

assert_called() {
  if grep -qxF "$2" "$work_dir/calls.log"; then pass "$1"; else fail "$1 (no se pidió $2)"; fi
}

assert_call_count() {
  # assert_call_count <descripción> <url> <nº esperado>
  local n
  n="$(grep -cxF "$2" "$work_dir/calls.log" || true)"
  if [[ "$n" -eq "$3" ]]; then pass "$1"; else fail "$1 ($n peticiones, se esperaban $3)"; fi
}

unset FAKE_HEALTH_CODE FAKE_PING_CODE FAKE_PING_VERSIONS FAKE_PING_BODY

# (a) Sin argumentos (o con uno solo): código distinto de 0 y uso.
run_script
assert_status_nonzero "a) sin argumentos termina con error"
assert_output_contains "a) sin argumentos muestra el uso" "Uso:"
run_script "$base"
assert_status_nonzero "a') sin versión termina con error"
assert_output_contains "a') sin versión muestra el uso" "Uso:"

# (b) /health 200 y ping 200 con la versión esperada: código 0.
run_script "$base" 0.3.0-3f2c1ab
assert_status_zero "b) health 200 y ping con la versión esperada terminan en éxito"
assert_called "b) pide /health" "$base/health"
assert_called "b) pide /api/v1/ping" "$base/api/v1/ping"
assert_output_contains "b) informa de la versión verificada" "0.3.0-3f2c1ab"

# (b') Barra final en la URL base: no duplica la barra.
run_script "$base/" 0.3.0-3f2c1ab
assert_status_zero "b') URL base con barra final termina en éxito"
assert_called "b') pide /health sin barra duplicada" "$base/health"

# (c) ping con la versión anterior en todos los intentos: error con esperada y recibida.
FAKE_PING_VERSIONS=0.2.0-8ea0e2a run_script "$base" 0.3.0-3f2c1ab
assert_status_nonzero "c) versión servida distinta termina con error"
assert_output_contains "c) el mensaje indica la versión esperada" "0.3.0-3f2c1ab"
assert_output_contains "c) el mensaje indica la versión recibida" "0.2.0-8ea0e2a"
assert_call_count "c) agota los reintentos" "$base/api/v1/ping" 3

# (d) /health 503 en todos los intentos: error con URL y código.
FAKE_HEALTH_CODE=503 run_script "$base" 0.3.0-3f2c1ab
assert_status_nonzero "d) health 503 termina con error"
assert_output_contains "d) el mensaje indica la URL" "$base/health"
assert_output_contains "d) el mensaje indica el código" "503"
assert_call_count "d) agota los reintentos" "$base/health" 3

# (e) Versión correcta tras un primer intento con la anterior: código 0.
FAKE_PING_VERSIONS="0.2.0-8ea0e2a 0.3.0-3f2c1ab" run_script "$base" 0.3.0-3f2c1ab
assert_status_zero "e) versión correcta en el segundo intento termina en éxito"
assert_call_count "e) pide ping dos veces" "$base/api/v1/ping" 2

# (f) ping 500: error con URL y código.
FAKE_PING_CODE=500 run_script "$base" 0.3.0-3f2c1ab
assert_status_nonzero "f) ping 500 termina con error"
assert_output_contains "f) el mensaje indica la URL de ping" "$base/api/v1/ping"
assert_output_contains "f) el mensaje indica el código" "500"

# (g) ping 200 sin JSON válido: error.
FAKE_PING_BODY='pong' run_script "$base" 0.3.0-3f2c1ab
assert_status_nonzero "g) ping sin JSON válido termina con error"
assert_output_contains "g) el mensaje indica el JSON" "JSON"

printf '\n%d ok, %d fallos\n' "$passes" "$failures"
[[ "$failures" -eq 0 ]]
