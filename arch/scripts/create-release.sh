#!/usr/bin/env bash
# Crea una release de Turnix siguiendo GitFlow (spec release-management, design
# D1-D2 del cambio release-script).
#
# Uso:
#   arch/scripts/create-release.sh <X.Y.Z> <nº-issue> <fichero-changelog>
#   arch/scripts/create-release.sh tag <X.Y.Z>
#
# Variables de entorno:
#   RELEASE_DATE  fecha (AAAA-MM-DD) de la sección del CHANGELOG; por defecto,
#                 date +%F. Pensada para los tests.
#
# Se puede ejecutar desde cualquier directorio del repositorio. Nunca hace
# merge, push --force ni borra ramas remotas.
set -euo pipefail

usage() {
  local name="${0##*/}"
  printf 'Uso:\n' >&2
  printf '  %s <X.Y.Z> <nº-issue> <fichero-changelog>\n' "$name" >&2
  printf '      Crea release/<X.Y.Z> desde develop con main integrado, actualiza versiones y\n' >&2
  printf '      CHANGELOG.md, hace push y abre las PRs contra main y contra develop.\n' >&2
  printf '  %s tag <X.Y.Z>\n' "$name" >&2
  printf '      Tras mergear la PR en main: crea el tag vX.Y.Z y la GitHub Release.\n' >&2
}

die() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

require_tools() {
  local tool
  for tool in "$@"; do
    if ! command -v "$tool" >/dev/null 2>&1; then
      die "no se encuentra \"$tool\" en el PATH; instálalo antes de crear la release."
    fi
  done
}

phase=none
release_branch=
initial_ref=
tmp_dir=

semver_pattern='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'

check_version_format() {
  if [[ ! "$1" =~ $semver_pattern ]]; then
    die "la versión \"$1\" no tiene el formato X.Y.Z (p. ej. 0.2.0)."
  fi
}

# Último tag vX.Y.Z (sin la v), o vacío si no hay ninguno.
last_version() {
  git tag -l 'v*' | { grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' || true; } | sed 's/^v//' | sort -V | tail -n 1
}

tag_exists() {
  git show-ref --verify --quiet "refs/tags/v$1" ||
    [[ -n "$(git ls-remote --tags origin "refs/tags/v$1")" ]]
}

branch_exists() {
  git show-ref --verify --quiet "refs/heads/$1" ||
    [[ -n "$(git ls-remote --heads origin "refs/heads/$1")" ]]
}

go_to_repo_root() {
  local root
  root="$(git rev-parse --show-toplevel 2>/dev/null)" ||
    die "hay que ejecutar el script dentro del repositorio de Turnix."
  cd "$root"
}

# Quita las líneas en blanco del principio y del final de la entrada.
trim_blank_lines() {
  awk '{ lines[NR] = $0 } NF { if (!first) first = NR; last = NR }
    END { if (first) for (i = first; i <= last; i++) print lines[i] }'
}

# extract_section <versión>: cuerpo de la sección "## [<versión>]" del CHANGELOG
# leído por la entrada estándar (sin el título), hasta la siguiente sección o
# los enlaces finales.
extract_section() {
  awk -v h="## [$1]" '
    index($0, h) == 1 { inside = 1; next }
    inside && (/^## \[/ || /^\[[0-9]+\.[0-9]+\.[0-9]+\]: /) { exit }
    inside { print }' | trim_blank_lines
}

# set_package_version <fichero> <versión>: primer "version": "…" de package.json.
set_package_version() {
  awk -v v="$2" '
    !done && /"version"[[:space:]]*:[[:space:]]*"[^"]*"/ {
      sub(/"version"[[:space:]]*:[[:space:]]*"[^"]*"/, "\"version\": \"" v "\""); done = 1
    }
    { print }' "$1" >"$tmp_dir/package.json"
  mv "$tmp_dir/package.json" "$1"
  grep -q "\"version\": \"$2\"" "$1" || die "no se ha encontrado \"version\" en $1."
}

# set_pyproject_version <fichero> <versión>: version = "…" de la sección [project].
set_pyproject_version() {
  awk -v v="$2" '
    /^[[:space:]]*\[/ { section = $0; gsub(/[[:space:]]/, "", section) }
    !done && section == "[project]" && /^version[[:space:]]*=/ { $0 = "version = \"" v "\""; done = 1 }
    { print }' "$1" >"$tmp_dir/pyproject.toml"
  mv "$tmp_dir/pyproject.toml" "$1"
  grep -q "^version = \"$2\"" "$1" || die "no se ha encontrado version en la sección [project] de $1."
}

changelog_header="$(
  cat <<'MD'
# Changelog

Todos los cambios relevantes de Turnix se documentan en este fichero.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [versionado semántico](https://semver.org/lang/es/). Cada versión se publica en `main` con el tag `vX.Y.Z` (GitFlow, ver [`AGENTS.md`](AGENTS.md)).
MD
)"

# update_changelog <versión> <fecha> <fichero-notas> <url-del-enlace>
update_changelog() {
  local section="$tmp_dir/section.md"
  { printf '## [%s] - %s\n\n' "$1" "$2"; trim_blank_lines <"$3"; } >"$section"
  [[ -f CHANGELOG.md ]] || printf '%s\n' "$changelog_header" >CHANGELOG.md
  awk -v link="[$1]: $4" '
    FNR == NR { sec = sec $0 "\n"; next }
    !s && /^## \[/ { printf "%s\n", sec; s = 1 }
    !l && /^\[[0-9]+\.[0-9]+\.[0-9]+\]: / { print link; l = 1 }
    { print }
    END {
      if (!s) printf "\n%s", sec
      if (!l) printf "\n%s\n", link
    }' "$section" CHANGELOG.md >"$tmp_dir/CHANGELOG.md"
  mv "$tmp_dir/CHANGELOG.md" CHANGELOG.md
}

# Deshace la preparación local si el script falla antes del push.
rollback() {
  local code=$?
  rm -rf "$tmp_dir"
  if [[ $code -ne 0 && "$phase" == local ]]; then
    git merge --abort >/dev/null 2>&1 || true
    # El árbol estaba limpio al empezar: solo se descartan cambios del script.
    git reset -q --hard || true
    git checkout -q "$initial_ref" || true
    git branch -q -D "$release_branch" 2>/dev/null || true
    printf 'Se ha deshecho la preparación: rama local %s borrada, de vuelta en %s. No se ha hecho push.\n' \
      "$release_branch" "$initial_ref" >&2
  fi
  if [[ $code -ne 0 && "$phase" == pushed ]]; then
    printf 'La rama %s ya está en origin; revisa el error y crea las PRs que falten con gh pr create.\n' \
      "$release_branch" >&2
  fi
  exit "$code"
}

# ---------------------------------------------------------------------------
# Fase 1: preparar la release
# ---------------------------------------------------------------------------

prepare_release() {
  local version="$1" issue="$2" notes_arg="$3" notes_file last

  require_tools git gh uv
  check_version_format "$version"
  [[ "$issue" =~ ^[1-9][0-9]*$ ]] || die "el nº de issue \"$issue\" debe ser un número (p. ej. 12)."

  # Ruta absoluta del fichero de notas antes de cambiar de directorio.
  if [[ "$notes_arg" == /* ]]; then notes_file="$notes_arg"; else notes_file="$PWD/$notes_arg"; fi
  if [[ ! -f "$notes_file" ]] || ! grep -q '[^[:space:]]' "$notes_file"; then
    die "el fichero de CHANGELOG \"$notes_arg\" no existe o está vacío."
  fi

  go_to_repo_root
  if [[ -n "$(git status --porcelain)" ]]; then
    die "el árbol de trabajo debe estar limpio (haz commit o descarta los cambios)."
  fi

  git fetch --quiet --tags origin
  last="$(last_version)"
  if tag_exists "$version"; then
    die "el tag v$version ya existe; la versión debe ser mayor que ${last:-$version}."
  fi
  if [[ -n "$last" ]] &&
    [[ "$version" == "$last" || "$(printf '%s\n%s\n' "$last" "$version" | sort -V | tail -n 1)" != "$version" ]]; then
    die "la versión $version debe ser mayor que $last (último tag v$last)."
  fi
  branch_exists "release/$version" && die "la rama release/$version ya existe (local o en origin)."

  local date="${RELEASE_DATE:-$(date +%F)}" repo conflicts
  [[ "$date" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || die "RELEASE_DATE \"$date\" no tiene el formato AAAA-MM-DD."
  repo="$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
  [[ -n "$repo" ]] || die "gh no ha devuelto el repositorio de GitHub (gh repo view)."

  # A partir de aquí, cualquier fallo deshace la rama local (trap rollback).
  release_branch="release/$version"
  initial_ref="$(git symbolic-ref --short -q HEAD || git rev-parse HEAD)"
  tmp_dir="$(mktemp -d)"
  phase=local
  trap rollback EXIT

  printf '==> Creando %s desde origin/develop\n' "$release_branch"
  git checkout -q --no-track -b "$release_branch" origin/develop

  printf '==> Integrando origin/main en %s\n' "$release_branch"
  if ! git merge -q --no-ff --no-edit -m "Merge main en $release_branch" origin/main >/dev/null 2>&1; then
    conflicts="$(git diff --name-only --diff-filter=U | tr '\n' ' ')"
    die "conflicto al integrar origin/main en $release_branch (${conflicts% }). Sincroniza main y develop con una PR y vuelve a intentarlo."
  fi

  printf '==> Versión %s en front/package.json y back/pyproject.toml\n' "$version"
  set_package_version front/package.json "$version"
  set_pyproject_version back/pyproject.toml "$version"
  if ! (cd back && uv lock); then
    die "uv lock ha fallado en back/; revisa la conexión o la caché de uv y vuelve a intentarlo."
  fi
  git add front/package.json back/pyproject.toml back/uv.lock
  if git diff --cached --quiet; then
    printf '    (las versiones ya eran %s; sin commit de versión)\n' "$version"
  else
    git commit -q -m "#$issue :: Versión $version"
  fi

  printf '==> CHANGELOG.md: sección %s - %s\n' "$version" "$date"
  update_changelog "$version" "$date" "$notes_file" "https://github.com/$repo/releases/tag/v$version"
  git add CHANGELOG.md
  git commit -q -m "#$issue :: CHANGELOG de la versión $version"

  local body="$tmp_dir/pr-body.md" url_main url_develop
  {
    printf '## Release %s\n\n' "$version"
    extract_section "$version" <CHANGELOG.md
    printf '\n---\n\nRefs #%s\n\n' "$issue"
    cat <<MD
**Cómo mergear:** con «Create a merge commit» (nunca squash ni rebase), primero la PR contra \`main\` y después la PR contra \`develop\`. Tras el merge en \`main\`: \`arch/scripts/create-release.sh tag $version\`.
MD
  } >"$body"

  printf '==> Push de %s a origin\n' "$release_branch"
  phase=pushed
  git push -u origin "$release_branch"

  printf '==> Abriendo las PRs contra main y develop\n'
  url_main="$(gh pr create --base main --head "$release_branch" --title "#$issue :: Release $version" --body-file "$body")"
  url_develop="$(gh pr create --base develop --head "$release_branch" --title "#$issue :: Release $version en develop" --body-file "$body")"
  phase=finished

  git checkout -q "$initial_ref"
  printf '\nRelease %s preparada en %s.\n' "$version" "$release_branch"
  printf '  PR contra main:    %s\n' "$url_main"
  printf '  PR contra develop: %s\n' "$url_develop"
  printf 'Mergea con «Create a merge commit»: primero main y después develop. Luego:\n'
  printf '  arch/scripts/create-release.sh tag %s\n' "$version"
}

# ---------------------------------------------------------------------------
# Fase 2: tag y GitHub Release tras el merge en main
# ---------------------------------------------------------------------------

tag_release() {
  local version="$1" merged sha notes

  require_tools git gh
  check_version_format "$version"
  go_to_repo_root

  git fetch --quiet --tags origin
  tag_exists "$version" && die "el tag v$version ya existe; no se crea nada."

  merged="$(gh pr list --head "release/$version" --base main --state merged --json number --jq length)"
  if [[ -z "$merged" || "$merged" == 0 ]]; then
    die "la PR de release/$version contra main no está mergeada: primero hay que mergear la PR en main (con «Create a merge commit»)."
  fi

  tmp_dir="$(mktemp -d)"
  trap 'rm -rf "$tmp_dir"' EXIT
  notes="$tmp_dir/notes.md"
  git show origin/main:CHANGELOG.md 2>/dev/null | extract_section "$version" >"$notes" || true
  [[ -s "$notes" ]] || die "el CHANGELOG.md de origin/main no tiene la sección [$version]."

  # SHA completo: GitHub rechaza el SHA corto en --target.
  sha="$(git rev-parse origin/main)"
  printf '==> Creando el tag v%s y la GitHub Release sobre origin/main (%s)\n' "$version" "$sha"
  gh release create "v$version" --target "$sha" --title "v$version" --notes-file "$notes"
  git fetch --quiet --tags origin

  printf '\nRelease v%s publicada. Si la PR de release/%s contra develop sigue abierta, mergéala también.\n' \
    "$version" "$version"
}

# ---------------------------------------------------------------------------

if [[ "${1:-}" == tag ]]; then
  if [[ $# -ne 2 || -z "${2:-}" ]]; then
    usage
    exit 2
  fi
  tag_release "$2"
  exit 0
fi

if [[ $# -ne 3 || -z "${1:-}" || -z "${2:-}" || -z "${3:-}" ]]; then
  usage
  exit 2
fi

prepare_release "$1" "$2" "$3"
