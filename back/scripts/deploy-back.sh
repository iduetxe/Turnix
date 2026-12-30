#!/usr/bin/env bash
# Publica una versión del back en el servicio Cloud Run de dev (spec
# api-deployment, design D9 de back-skeleton y D2 y D8 de back-deploy-pipeline):
#   1. docker build (linux/amd64) de back/ con APP_VERSION=<versión>
#   2. docker push al repositorio de Artifact Registry turnix-dev-images
#   3. gcloud run services update turnix-dev-back con esa imagen
# Si un paso falla, los siguientes no se ejecutan (set -e).
#
# Uso: back/scripts/deploy-back.sh <project_id> <region> [version]
#   version: etiqueta de la imagen; por defecto, la que calcula back-version.sh:
#            <version de [project] en back/pyproject.toml>-<commit de 7 caracteres>
#            (p. ej. 0.3.0-3f2c1ab). Si no se puede calcular, no se invoca ni
#            docker ni gcloud.
#
# Requisitos: docker, gcloud autenticado y
#   gcloud auth configure-docker <region>-docker.pkg.dev
# El script lee back/ pero no lo modifica. Solo usa builtins de bash además de
# docker, gcloud y git (este último, a través de back-version.sh).
# Tests: back/tests/unit/scripts/test_deploy_back.py (herramientas falsas, sin GCP).
set -euo pipefail

usage() {
  printf 'Uso: %s <project_id> <region> [version]\n' "${0##*/}" >&2
  printf '  project_id: proyecto GCP de dev (p. ej. turnix-dev-example)\n' >&2
  printf '  region:     región del repositorio y del servicio (p. ej. europe-southwest1)\n' >&2
  printf '  version:    etiqueta de la imagen (por defecto, <X.Y.Z>-<sha7> de back-version.sh)\n' >&2
}

if [[ $# -lt 2 || $# -gt 3 || -z "${1:-}" || -z "${2:-}" ]]; then
  usage
  exit 2
fi

project_id="$1"
region="$2"
version="${3:-}"

# Etiqueta válida de Docker: [A-Za-z0-9_][A-Za-z0-9_.-]{0,127}.
tag_pattern='^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$'
if [[ -n "$version" && ! "$version" =~ $tag_pattern ]]; then
  printf 'Error: la versión "%s" no es una etiqueta de Docker válida.\n' "$version" >&2
  exit 2
fi

for tool in docker gcloud; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    printf 'Error: no se encuentra "%s" en el PATH; instálalo antes de publicar el back.\n' "$tool" >&2
    exit 1
  fi
done

script_dir="$(cd "${BASH_SOURCE[0]%/*}" && pwd)"
repo_root="$(cd "$script_dir/../.." && pwd)"

if [[ -z "$version" ]]; then
  if ! command -v git >/dev/null 2>&1; then
    printf 'Error: no se encuentra "git" en el PATH; indica la versión como tercer argumento.\n' >&2
    exit 1
  fi
  # Se invoca con el bash en curso: el PATH puede no contener bash.
  if ! version="$("$BASH" "$script_dir/back-version.sh" "$repo_root")"; then
    printf 'Error: no se ha podido calcular la versión del back; indica la versión como tercer argumento.\n' >&2
    exit 1
  fi
  if [[ ! "$version" =~ $tag_pattern ]]; then
    printf 'Error: back-version.sh devolvió una versión no válida: "%s".\n' "$version" >&2
    exit 1
  fi
fi

service="turnix-dev-back"
image="${region}-docker.pkg.dev/${project_id}/turnix-dev-images/back:${version}"

printf '==> Construyendo %s\n' "$image"
docker build --platform linux/amd64 --build-arg "APP_VERSION=${version}" -t "$image" "$repo_root/back"

printf '==> Subiendo %s\n' "$image"
docker push "$image"

printf '==> Desplegando %s en %s (%s)\n' "$image" "$service" "$region"
gcloud run services update "$service" --image "$image" --region "$region" --project "$project_id"

printf '==> Publicado %s en %s\n' "$image" "$service"
