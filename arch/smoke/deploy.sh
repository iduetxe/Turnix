#!/usr/bin/env bash
# Publica la página de prueba (arch/smoke/public/) en un site de Firebase Hosting
# creado por Terraform (design D3). Genera firebase.json con el site indicado
# (no versionado) y ejecuta `firebase deploy --only hosting --project <id>`.
#
# Uso: deploy.sh <project_id> <site_id>
set -euo pipefail

usage() {
  printf 'Uso: %s <project_id> <site_id>\n' "${0##*/}" >&2
  printf '  project_id  ID del proyecto GCP (p. ej. turnix-dev-example)\n' >&2
  printf '  site_id     site de Firebase Hosting (salida site_id de arch/envs/dev)\n' >&2
}

if [[ $# -ne 2 || -z "$1" || -z "$2" ]]; then
  usage
  exit 2
fi

project_id="$1"
site_id="$2"

if [[ ! "${project_id}" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]]; then
  printf 'Error: project_id no válido: %s\n' "${project_id}" >&2
  exit 2
fi

if [[ ! "${site_id}" =~ ^[a-z0-9-]+$ ]]; then
  printf 'Error: site_id no válido (solo minúsculas, dígitos y guiones): %s\n' "${site_id}" >&2
  exit 2
fi

if ! command -v firebase >/dev/null 2>&1; then
  printf 'Error: no se encuentra la Firebase CLI (firebase). Instálala con: npm install -g firebase-tools\n' >&2
  exit 127
fi

script_path="${BASH_SOURCE[0]}"
script_dir="."
if [[ "${script_path}" == */* ]]; then
  script_dir="${script_path%/*}"
fi
cd "${script_dir}"

cat > firebase.json <<JSON
{
  "hosting": {
    "site": "${site_id}",
    "public": "public",
    "ignore": ["firebase.json", "**/.*"]
  }
}
JSON

firebase deploy --only hosting --project "${project_id}" --non-interactive
