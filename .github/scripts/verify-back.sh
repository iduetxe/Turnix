#!/usr/bin/env bash
# Verifica que el back publicado responde y sirve la versión esperada (spec
# continuous-delivery, "Verificación del back tras publicar"; design D4 de
# back-deploy-pipeline).
#
# Uso: verify-back.sh <url_base> <version>
#   url_base  URL del servicio (p. ej. https://turnix-dev-back-abc123-no.a.run.app)
#   version   versión publicada (p. ej. 0.3.0-3f2c1ab)
#
# En cada intento exige que /health responda HTTP 200 y que /api/v1/ping responda
# HTTP 200 con el campo "version" igual a la versión publicada. Reintenta unas
# pocas veces porque Cloud Run puede tardar en servir la nueva revisión o en
# arrancar en frío. Si se agotan los intentos, imprime la URL y el motivo
# (código HTTP o versión esperada y recibida) y termina con código distinto de 0.
# El JSON se lee con python3.
#
# Variables opcionales:
#   VERIFY_BACK_ATTEMPTS  intentos (por defecto 10)
#   VERIFY_BACK_DELAY     segundos entre intentos (por defecto 6)
set -euo pipefail

usage() {
  printf 'Uso: %s <url_base> <version>\n' "${0##*/}" >&2
  printf '  url_base: URL del back publicado (p. ej. https://turnix-dev-back-abc123-no.a.run.app)\n' >&2
  printf '  version:  versión publicada que debe devolver /api/v1/ping (p. ej. 0.3.0-3f2c1ab)\n' >&2
}

if [[ $# -ne 2 || -z "${1:-}" || -z "${2:-}" ]]; then
  usage
  exit 2
fi

base_url="${1%/}"
expected="$2"
attempts="${VERIFY_BACK_ATTEMPTS:-10}"
delay="${VERIFY_BACK_DELAY:-6}"

body_file="$(mktemp)"
trap 'rm -f "$body_file"' EXIT

# fetch <url>: deja el cuerpo en $body_file e imprime el código HTTP (000 si curl falla).
fetch() {
  local code
  : >"$body_file"
  code="$(curl -sS --max-time 30 -o "$body_file" -w '%{http_code}' "$1")" || code="${code:-000}"
  printf '%s' "${code:-000}"
}

# check_once: devuelve 0 si /health y /api/v1/ping son correctos. Deja el motivo
# del fallo en $reason.
check_once() {
  local url code received
  url="$base_url/health"
  code="$(fetch "$url")"
  if [[ "$code" != "200" ]]; then
    reason="$url -> HTTP $code"
    return 1
  fi
  url="$base_url/api/v1/ping"
  code="$(fetch "$url")"
  if [[ "$code" != "200" ]]; then
    reason="$url -> HTTP $code"
    return 1
  fi
  if ! received="$(python3 -c '
import json, sys
data = json.load(sys.stdin)
if not isinstance(data, dict) or not isinstance(data.get("version"), str):
    sys.exit(1)
print(data["version"])
' <"$body_file" 2>/dev/null)"; then
    reason="$url -> HTTP 200 pero la respuesta no es un JSON con el campo version"
    return 1
  fi
  if [[ "$received" != "$expected" ]]; then
    reason="$url -> versión esperada $expected, recibida $received"
    return 1
  fi
  return 0
}

reason=""
for ((i = 1; i <= attempts; i++)); do
  if check_once; then
    printf 'OK: %s/health responde 200\n' "$base_url"
    printf 'OK: %s/api/v1/ping responde 200 con la versión %s\n' "$base_url" "$expected"
    printf '==> Back verificado: %s (%s)\n' "$base_url" "$expected"
    exit 0
  fi
  printf 'Intento %d/%d: %s\n' "$i" "$attempts" "$reason" >&2
  if ((i < attempts)); then
    sleep "$delay"
  fi
done

printf 'Error: la verificación del back ha fallado (%s)\n' "$reason" >&2
exit 1
