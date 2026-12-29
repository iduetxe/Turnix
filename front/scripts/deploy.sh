#!/usr/bin/env bash
# Construye el front y lo publica en el site de Firebase Hosting de un entorno.
#
# Uso: scripts/deploy.sh <project_id> <site_id> [app_env]
#   project_id  ID del proyecto GCP/Firebase (p. ej. turnix-dev-example)
#   site_id     Site de Firebase Hosting creado por Terraform (p. ej. turnix-dev-web)
#   app_env     Valor de VITE_APP_ENV para el build (por defecto: dev)
#
# Requisitos: Firebase CLI (firebase) y pnpm en el PATH, y sesión iniciada en Firebase.
set -euo pipefail

usage() {
  printf 'Uso: %s <project_id> <site_id> [app_env]\n' "${0##*/}" >&2
  printf '  app_env: valor de VITE_APP_ENV para el build (por defecto: dev)\n' >&2
}

if [[ $# -lt 2 || $# -gt 3 || -z "${1:-}" || -z "${2:-}" ]]; then
  usage
  exit 2
fi

project_id="$1"
site_id="$2"
app_env="${3:-dev}"

if ! command -v firebase >/dev/null 2>&1; then
  printf 'Error: no se encuentra la Firebase CLI (firebase). Instálala con: npm install -g firebase-tools\n' >&2
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  printf 'Error: no se encuentra pnpm. Actívalo con: corepack enable pnpm\n' >&2
  exit 1
fi

script_dir="${BASH_SOURCE[0]%/*}"
[[ "$script_dir" == "${BASH_SOURCE[0]}" ]] && script_dir="."
cd "$script_dir/.."

printf '==> Construyendo el front (VITE_APP_ENV=%s)\n' "$app_env"
if ! VITE_APP_ENV="$app_env" pnpm build; then
  printf 'Error: el build ha fallado; no se publica nada.\n' >&2
  exit 1
fi

printf '==> Asociando el target "web" al site %s del proyecto %s\n' "$site_id" "$project_id"
firebase target:apply hosting web "$site_id" --project "$project_id"

printf '==> Publicando en Firebase Hosting\n'
firebase deploy --only hosting:web --project "$project_id" --non-interactive

printf '==> Publicado en https://%s.web.app\n' "$site_id"
