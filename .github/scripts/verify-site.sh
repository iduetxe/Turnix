#!/usr/bin/env bash
# Verifica que un site publicado del front responde correctamente.
#
# Uso: verify-site.sh <url_base>
#   url_base  URL del site (p. ej. https://turnix-dev-web.web.app)
#
# Pide la raíz y una ruta profunda (rewrite SPA) y exige en ambas HTTP 200 y un
# <title> que contenga "Turnix". Reintenta unas pocas veces para absorber la
# propagación de la CDN. Si alguna comprobación falla, imprime la URL y el
# motivo y termina con código distinto de 0.
#
# Variables opcionales:
#   VERIFY_SITE_ATTEMPTS  intentos por URL (por defecto 6)
#   VERIFY_SITE_DELAY     segundos entre intentos (por defecto 10)
set -euo pipefail

usage() {
  printf 'Uso: %s <url_base>\n' "${0##*/}" >&2
  printf '  url_base: URL del site publicado (p. ej. https://turnix-dev-web.web.app)\n' >&2
}

if [[ $# -ne 1 || -z "${1:-}" ]]; then
  usage
  exit 2
fi

base_url="${1%/}"
attempts="${VERIFY_SITE_ATTEMPTS:-6}"
delay="${VERIFY_SITE_DELAY:-10}"

body_file="$(mktemp)"
trap 'rm -f "$body_file"' EXIT

# check_url <url>: devuelve 0 si la URL responde 200 con "Turnix" en el <title>.
# Deja el motivo del último fallo en $reason.
check_url() {
  local url="$1" code
  : >"$body_file"
  code="$(curl -sS --max-time 30 -o "$body_file" -w '%{http_code}' "$url")" || code="${code:-000}"
  if [[ "$code" != "200" ]]; then
    reason="HTTP $code"
    return 1
  fi
  if ! tr '\n' ' ' <"$body_file" | grep -qiE '<title>[^<]*Turnix[^<]*</title>'; then
    reason="HTTP 200 pero el <title> no contiene Turnix"
    return 1
  fi
  return 0
}

for path in "/" "/cualquier/ruta"; do
  url="$base_url$path"
  reason=""
  ok=false
  for ((i = 1; i <= attempts; i++)); do
    if check_url "$url"; then
      ok=true
      break
    fi
    printf 'Intento %d/%d: %s -> %s\n' "$i" "$attempts" "$url" "$reason" >&2
    if ((i < attempts)); then
      sleep "$delay"
    fi
  done
  if [[ "$ok" != true ]]; then
    printf 'Error: la verificación de %s ha fallado (%s)\n' "$url" "$reason" >&2
    exit 1
  fi
  printf 'OK: %s responde 200 con Turnix en el <title>\n' "$url"
done

printf '==> Site verificado: %s\n' "$base_url"
