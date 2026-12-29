#!/usr/bin/env bash
# Tests de .github/scripts/verify-site.sh con un curl falso en un PATH controlado.
#
# Uso: bash .github/tests/verify_site_test.sh
#
# El curl falso responde según variables de entorno:
#   FAKE_ROOT_CODE  código HTTP para la ruta raíz (por defecto 200)
#   FAKE_DEEP_CODE  código HTTP para cualquier otra ruta (por defecto 200)
#   FAKE_BODY       cuerpo devuelto (por defecto una página con <title>Turnix</title>)
# y registra cada URL pedida en $FAKE_LOG.
set -euo pipefail

tests_dir="$(cd "${BASH_SOURCE[0]%/*}" && pwd)"
script="$tests_dir/../scripts/verify-site.sh"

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
path="${url#*://*/}"
if [[ "$url" == "$path" || -z "$path" ]]; then
  code="${FAKE_ROOT_CODE:-200}"
else
  code="${FAKE_DEEP_CODE:-200}"
fi
body="${FAKE_BODY:-<!doctype html><html><head><title>Turnix</title></head><body></body></html>}"
if [[ -n "$out" ]]; then
  printf '%s' "$body" >"$out"
fi
printf '%s' "$code"
FAKE
chmod +x "$fake_bin/curl"

failures=0
passes=0

# Ejecuta el script con el PATH controlado (curl falso primero) y sin esperas
# entre reintentos. Deja la salida combinada en $output y el código en $status.
run_script() {
  : >"$work_dir/calls.log"
  set +e
  output="$(FAKE_LOG="$work_dir/calls.log" PATH="$fake_bin:$PATH" \
    VERIFY_SITE_ATTEMPTS=2 VERIFY_SITE_DELAY=0 \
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

# (a) Sin argumentos: código distinto de 0 y uso.
unset FAKE_ROOT_CODE FAKE_DEEP_CODE FAKE_BODY
run_script
assert_status_nonzero "a) sin argumentos termina con error"
assert_output_contains "a) sin argumentos muestra el uso" "Uso:"

# (b) Raíz y ruta profunda 200 con <title>Turnix</title>: código 0.
run_script "https://turnix-dev-web.web.app"
assert_status_zero "b) raíz y ruta profunda 200 con Turnix terminan en éxito"
assert_called "b) pide la raíz" "https://turnix-dev-web.web.app/"
assert_called "b) pide la ruta profunda" "https://turnix-dev-web.web.app/cualquier/ruta"

# (b') Barra final en la URL base: no duplica la barra.
run_script "https://turnix-dev-web.web.app/"
assert_status_zero "b') URL base con barra final termina en éxito"
assert_called "b') pide la raíz sin barra duplicada" "https://turnix-dev-web.web.app/"

# (c) Raíz 404: código distinto de 0 y mensaje con URL y código.
FAKE_ROOT_CODE=404 run_script "https://turnix-dev-web.web.app"
assert_status_nonzero "c) raíz 404 termina con error"
assert_output_contains "c) el mensaje indica la URL" "https://turnix-dev-web.web.app/"
assert_output_contains "c) el mensaje indica el código" "404"

# (c') Ruta profunda 404 con raíz 200: también falla.
FAKE_DEEP_CODE=404 run_script "https://turnix-dev-web.web.app"
assert_status_nonzero "c') ruta profunda 404 termina con error"
assert_output_contains "c') el mensaje indica la ruta profunda" "https://turnix-dev-web.web.app/cualquier/ruta"

# (d) 200 sin Turnix en el título: código distinto de 0.
FAKE_BODY='<!doctype html><html><head><title>Site Not Found</title></head><body>Turnix</body></html>' \
  run_script "https://turnix-dev-web.web.app"
assert_status_nonzero "d) 200 sin Turnix en el título termina con error"
assert_output_contains "d) el mensaje indica el título" "title"

printf '\n%d ok, %d fallos\n' "$passes" "$failures"
[[ "$failures" -eq 0 ]]
