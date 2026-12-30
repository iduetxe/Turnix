#!/usr/bin/env bash
# Calcula la versión publicada del back (spec continuous-delivery, "Versión
# publicada del back"; design D2 y D8 de back-deploy-pipeline):
#   <version de [project] en back/pyproject.toml>-<git rev-parse --short=7 HEAD>
# p. ej. 0.3.0-3f2c1ab. La imprime en stdout y la valida como etiqueta de Docker.
#
# Uso: back/scripts/back-version.sh [raíz_del_repo]
#   raíz_del_repo: por defecto, la raíz del repositorio que contiene este script.
#
# Solo usa builtins de bash además de git. Falla con código distinto de 0 si no
# encuentra la version en la sección [project] de back/pyproject.toml, si git
# falla o si el resultado no es una etiqueta de Docker válida.
# Tests: back/tests/unit/scripts/test_back_version.py (git falso, sin red).
set -euo pipefail

usage() {
  printf 'Uso: %s [raíz_del_repo]\n' "${0##*/}" >&2
  printf '  raíz_del_repo: raíz del repositorio (por defecto, la que contiene este script)\n' >&2
}

die() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

if [[ $# -gt 1 ]]; then
  usage
  exit 2
fi

if [[ $# -eq 1 ]]; then
  repo_root="$1"
else
  script_dir="$(cd "${BASH_SOURCE[0]%/*}" && pwd)"
  repo_root="$(cd "$script_dir/../.." && pwd)"
fi

pyproject="$repo_root/back/pyproject.toml"
[[ -f "$pyproject" ]] || die "no se encuentra back/pyproject.toml en $repo_root."

# Lee la version de la sección [project] línea a línea (igual criterio que
# set_pyproject_version de arch/scripts/create-release.sh).
section=""
pkg_version=""
version_re='^version[[:space:]]*=[[:space:]]*["'\'']([^"'\'']+)["'\'']'
while IFS= read -r line || [[ -n "$line" ]]; do
  line="${line%$'\r'}"
  if [[ "$line" =~ ^[[:space:]]*\[ ]]; then
    section="${line//[[:space:]]/}"
    continue
  fi
  if [[ "$section" == "[project]" && "$line" =~ $version_re ]]; then
    pkg_version="${BASH_REMATCH[1]}"
    break
  fi
done <"$pyproject"

[[ -n "$pkg_version" ]] || die "no se ha encontrado version en la sección [project] de back/pyproject.toml."

sha="$(git -C "$repo_root" rev-parse --short=7 HEAD)" || die "git rev-parse --short=7 HEAD ha fallado en $repo_root."

version="${pkg_version}-${sha}"

# Etiqueta válida de Docker: [A-Za-z0-9_][A-Za-z0-9_.-]{0,127}.
tag_pattern='^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$'
[[ "$version" =~ $tag_pattern ]] || die "\"$version\" no es una etiqueta de Docker válida."

printf '%s\n' "$version"
