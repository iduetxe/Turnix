#!/usr/bin/env bash
# Tests de arch/scripts/create-release.sh (spec release-management, design D3
# del cambio release-script).
#
# Uso: bash arch/scripts/tests/create_release_test.sh
#
# Cada escenario crea, en un directorio temporal (mktemp + trap de limpieza):
#   - un remoto "bare" local (remote.git) con las ramas main y develop, el tag
#     v0.1.0 y un commit exclusivo de main ("CHANGELOG de la versión 0.1.0");
#   - un clon de trabajo (work/) en la rama feature/99-trabajo, con
#     core.hooksPath apuntando a un directorio vacío y user.name/email ficticios.
# El script se ejecuta con PATH igual a un directorio controlado que contiene:
#   - git: envoltorio que registra la llamada en $FAKE_LOG y ejecuta el git real;
#   - gh y uv FALSOS que registran sus llamadas en $FAKE_LOG (nunca hay red);
#   - enlaces a las utilidades básicas que usa el script.
# HOME, la configuración global y la del sistema de Git se aíslan, así que el
# test nunca toca GitHub, el repositorio real ni su origin.
#
# Comportamiento de los falsos (variables de entorno):
#   gh repo view ...           imprime example/turnix
#   gh pr create ...           copia el --body-file a $FAKE_DIR/pr-body-<n>.md e
#                              imprime https://github.com/example/turnix/pull/<n>
#   gh pr list ...             imprime 1 si FAKE_PR_MERGED=1 y 0 en otro caso
#   gh release create ...      copia el --notes-file a $FAKE_DIR/release-notes.md
#   uv lock                    añade una línea a uv.lock (en el directorio actual);
#                              termina con 1 si FAKE_UV_FAIL=1
set -euo pipefail

tests_dir="$(cd "${BASH_SOURCE[0]%/*}" && pwd)"
script="$tests_dir/../create-release.sh"
bash_bin="$(command -v bash)"
git_bin="$(command -v git)"

work_root="$(mktemp -d)"
trap 'rm -rf "$work_root"' EXIT

# Aislamiento de la configuración de Git del usuario y del sistema.
export HOME="$work_root/home"
export GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL=/dev/null
unset XDG_CONFIG_HOME GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
mkdir -p "$HOME" "$work_root/no-hooks"

export RELEASE_DATE=2026-12-30

# --- Herramientas del PATH controlado ---------------------------------------

base_tools=(awk cat date grep head mktemp mv rm sed sort tail tr)

make_git_wrapper() {
  cat >"$1/git" <<FAKE
#!$bash_bin
printf 'git %s\n' "\$*" >>"\$FAKE_LOG"
exec "$git_bin" "\$@"
FAKE
  chmod +x "$1/git"
}

make_fake_gh() {
  cat >"$1/gh" <<FAKE
#!$bash_bin
printf 'gh %s\n' "\$*" >>"\$FAKE_LOG"
arg_after() {
  local wanted="\$1"; shift
  while [[ \$# -gt 0 ]]; do
    if [[ "\$1" == "\$wanted" ]]; then printf '%s' "\${2:-}"; return; fi
    shift
  done
}
case "\${1:-} \${2:-}" in
  "repo view") printf 'example/turnix\n' ;;
  "pr create")
    n=\$(( \$(cat "\$FAKE_DIR/pr-count" 2>/dev/null || printf 0) + 1 ))
    printf '%s' "\$n" >"\$FAKE_DIR/pr-count"
    body="\$(arg_after --body-file "\$@")"
    [[ -n "\$body" ]] && cat "\$body" >"\$FAKE_DIR/pr-body-\$n.md"
    printf 'https://github.com/example/turnix/pull/%s\n' "\$n" ;;
  "pr list")
    if [[ "\${FAKE_PR_MERGED:-0}" == 1 ]]; then printf '1\n'; else printf '0\n'; fi ;;
  "release create")
    notes="\$(arg_after --notes-file "\$@")"
    [[ -n "\$notes" ]] && cat "\$notes" >"\$FAKE_DIR/release-notes.md"
    printf 'https://github.com/example/turnix/releases/tag/%s\n' "\${3:-}" ;;
esac
exit 0
FAKE
  chmod +x "$1/gh"
}

make_fake_uv() {
  cat >"$1/uv" <<FAKE
#!$bash_bin
printf 'uv %s @ %s\n' "\$*" "\$PWD" >>"\$FAKE_LOG"
if [[ "\${FAKE_UV_FAIL:-0}" == 1 ]]; then
  printf 'error de uv simulado\n' >&2
  exit 1
fi
if [[ "\${1:-}" == lock ]]; then
  printf '# uv lock simulado\n' >>uv.lock
fi
exit 0
FAKE
  chmod +x "$1/uv"
}

make_bin() {
  # make_bin <dir> <herramientas falsas...>
  local dir="$1" tool
  shift
  mkdir -p "$dir"
  for tool in "${base_tools[@]}"; do ln -s "$(command -v "$tool")" "$dir/$tool"; done
  for tool in "$@"; do
    case "$tool" in
      git) make_git_wrapper "$dir" ;;
      gh) make_fake_gh "$dir" ;;
      uv) make_fake_uv "$dir" ;;
    esac
  done
}

all_bin="$work_root/bin-all"
no_gh_bin="$work_root/bin-no-gh"
no_uv_bin="$work_root/bin-no-uv"
make_bin "$all_bin" git gh uv
make_bin "$no_gh_bin" git uv
make_bin "$no_uv_bin" git gh

# --- Fixture: remoto bare + clon de trabajo ---------------------------------

g() { "$git_bin" -c core.hooksPath="$work_root/no-hooks" -c user.name="Test" -c user.email="test@example.invalid" "$@"; }

changelog_header='# Changelog

Todos los cambios relevantes de Turnix se documentan en este fichero.
'

# new_fixture <nombre> [conflict|no-changelog]: deja en $remote y $clone las rutas del escenario.
new_fixture() {
  local dir="$work_root/$1" seed
  remote="$dir/remote.git"
  clone="$dir/work"
  seed="$dir/seed"
  mkdir -p "$dir"
  g init -q --bare --initial-branch=main "$remote"
  g init -q --initial-branch=main "$seed"
  mkdir -p "$seed/front" "$seed/back"
  cat >"$seed/front/package.json" <<'JSON'
{
  "name": "turnix-front",
  "private": true,
  "version": "0.0.0",
  "meta": {
    "version": "9.9.9"
  }
}
JSON
  cat >"$seed/back/pyproject.toml" <<'TOML'
[project]
name = "turnix-back"
version = "0.1.0"

[tool.fake]
version = "9.9.9"
TOML
  printf 'version = 1\n' >"$seed/back/uv.lock"
  if [[ "${2:-}" != no-changelog ]]; then printf '%s' "$changelog_header" >"$seed/CHANGELOG.md"; fi
  printf 'línea original\n' >"$seed/conflicto.txt"
  g -C "$seed" add -A
  g -C "$seed" commit -q -m "#1 :: Inicial"
  g -C "$seed" branch develop

  # Commit exclusivo de main: release 0.1.0 (versión del front y CHANGELOG).
  sed -i 's/"version": "0.0.0"/"version": "0.1.0"/' "$seed/front/package.json"
  if [[ "${2:-}" != no-changelog ]]; then cat >>"$seed/CHANGELOG.md"; else cat >/dev/null; fi <<'MD'

## [0.1.0] - 2026-12-29

### Añadido

- Primera versión.

[0.1.0]: https://github.com/example/turnix/releases/tag/v0.1.0
MD
  if [[ "${2:-}" == conflict ]]; then printf 'línea de main\n' >"$seed/conflicto.txt"; fi
  g -C "$seed" commit -q -am "#9 :: CHANGELOG de la versión 0.1.0"
  g -C "$seed" tag v0.1.0

  # Trabajo en develop posterior a la rama.
  g -C "$seed" checkout -q develop
  printf 'nuevo\n' >"$seed/develop.txt"
  if [[ "${2:-}" == conflict ]]; then printf 'línea de develop\n' >"$seed/conflicto.txt"; fi
  g -C "$seed" add -A
  g -C "$seed" commit -q -m "#6 :: Trabajo en develop"

  g -C "$seed" push -q "$remote" main develop v0.1.0
  g clone -q "$remote" "$clone"
  g -C "$clone" config core.hooksPath "$work_root/no-hooks"
  g -C "$clone" config user.name "Test"
  g -C "$clone" config user.email "test@example.invalid"
  g -C "$clone" checkout -q -b feature/99-trabajo origin/develop
  mkdir -p "$dir/fake"
  fake_dir="$dir/fake"
}

notes="$work_root/notas.md"
printf '### Añadido\n\n- Script de releases.\n' >"$notes"
empty_notes="$work_root/vacio.md"
printf '\n  \n' >"$empty_notes"

log="$work_root/calls.log"
failures=0
passes=0

# run_script <bin_dir> <cwd> [args...]: salida combinada en $output y código en $status.
run_script() {
  local bin_dir="$1" cwd="$2"
  shift 2
  : >"$log"
  start_head="$(g -C "$clone" rev-parse HEAD)"
  start_branch="$(g -C "$clone" symbolic-ref --short HEAD)"
  set +e
  output="$(cd "$cwd" && FAKE_LOG="$log" FAKE_DIR="$fake_dir" PATH="$bin_dir" "$bash_bin" "$script" "$@" 2>&1)"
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
  printf '       llamadas: %s\n' "$(cat "$log")"
}

check() {
  # check <descripción> <comando...>: pasa si el comando termina en 0.
  local desc="$1"
  shift
  if "$@" >/dev/null 2>&1; then pass "$desc"; else fail "$desc"; fi
}

assert_status_nonzero() {
  if [[ "$status" -ne 0 ]]; then pass "$1"; else fail "$1 (código 0)"; fi
}

assert_status_zero() {
  if [[ "$status" -eq 0 ]]; then pass "$1"; else fail "$1 (código $status)"; fi
}

assert_output_contains() {
  if [[ "$output" == *"$2"* ]]; then pass "$1"; else fail "$1 (falta '$2')"; fi
}

assert_called() {
  if grep -qF -- "$2" "$log"; then pass "$1"; else fail "$1 (no se llamó a '$2')"; fi
}

assert_not_called() {
  if ! grep -qF -- "$2" "$log"; then pass "$1"; else fail "$1 (se llamó a '$2')"; fi
}

assert_file_contains() {
  if [[ -f "$2" ]] && grep -qF -- "$3" "$2"; then pass "$1"; else fail "$1 (falta '$3' en ${2##*/})"; fi
}

local_branch_exists() { g -C "$clone" show-ref --verify --quiet "refs/heads/$1"; }
remote_branch_exists() { g --git-dir="$remote" show-ref --verify --quiet "refs/heads/$1"; }

# assert_no_effects <prefijo>: sin rama, commit, push ni PR.
assert_no_effects() {
  if ! local_branch_exists release/0.2.0; then pass "$1: no crea la rama local"; else fail "$1: no crea la rama local"; fi
  if [[ "$(g -C "$clone" rev-parse HEAD)" == "$start_head" && "$(g -C "$clone" symbolic-ref --short HEAD)" == "$start_branch" ]]; then
    pass "$1: sigue en la rama y commit iniciales"
  else
    fail "$1: sigue en la rama y commit iniciales"
  fi
  assert_not_called "$1: no hace push" "git push"
  assert_not_called "$1: no crea PRs" "gh pr create"
  assert_not_called "$1: no invoca uv lock" "uv lock"
}

# ============================================================================
# 1.1 Validaciones previas sin efectos
# ============================================================================

new_fixture v-usage
run_script "$all_bin" "$clone"
assert_status_nonzero "uso) sin argumentos termina con error"
assert_output_contains "uso) sin argumentos muestra el uso" "Uso:"
assert_no_effects "uso"

run_script "$all_bin" "$clone" 0.2.0 12
assert_status_nonzero "uso) con dos argumentos termina con error"
assert_output_contains "uso) con dos argumentos muestra el uso" "Uso:"

run_script "$all_bin" "$clone" tag
assert_status_nonzero "uso) tag sin versión termina con error"
assert_output_contains "uso) tag sin versión muestra el uso" "Uso:"

new_fixture v-format
run_script "$all_bin" "$clone" 0.2 12 "$notes"
assert_status_nonzero "formato) versión 0.2 termina con error"
assert_output_contains "formato) el mensaje cita X.Y.Z" "X.Y.Z"
assert_no_effects "formato"

run_script "$all_bin" "$clone" 0.2.0 abc "$notes"
assert_status_nonzero "formato) issue no numérica termina con error"
assert_output_contains "formato) el mensaje cita la issue" "issue"

new_fixture v-older
run_script "$all_bin" "$clone" 0.1.0 12 "$notes"
assert_status_nonzero "menor) 0.1.0 igual al último tag termina con error"
assert_output_contains "menor) el mensaje pide una versión mayor que 0.1.0" "mayor que 0.1.0"
assert_no_effects "menor 0.1.0"
run_script "$all_bin" "$clone" 0.0.9 12 "$notes"
assert_status_nonzero "menor) 0.0.9 termina con error"
assert_output_contains "menor) 0.0.9: el mensaje pide una versión mayor que 0.1.0" "mayor que 0.1.0"
assert_no_effects "menor 0.0.9"
run_script "$all_bin" "$clone" 0.1.10 12 "$notes"
assert_status_zero "menor) 0.1.10 se acepta (comparación semver, no lexicográfica)"

new_fixture v-dirty
printf 'cambio\n' >>"$clone/develop.txt"
run_script "$all_bin" "$clone" 0.2.0 12 "$notes"
assert_status_nonzero "sucio) árbol sucio termina con error"
assert_output_contains "sucio) el mensaje pide el árbol de trabajo limpio" "árbol de trabajo"
assert_no_effects "sucio"

new_fixture v-branch
g -C "$clone" push -q origin origin/develop:refs/heads/release/0.2.0
run_script "$all_bin" "$clone" 0.2.0 12 "$notes"
assert_status_nonzero "rama) release/0.2.0 en el remoto termina con error"
assert_output_contains "rama) el mensaje indica que la rama ya existe" "ya existe"
assert_no_effects "rama remota"

new_fixture v-local-branch
g -C "$clone" branch release/0.2.0 origin/develop
run_script "$all_bin" "$clone" 0.2.0 12 "$notes"
assert_status_nonzero "rama) release/0.2.0 local termina con error"
assert_output_contains "rama) local: el mensaje indica que la rama ya existe" "ya existe"
assert_not_called "rama) local: no hace push" "git push"

new_fixture v-tag
g -C "$clone" tag v0.2.0 origin/develop
g -C "$clone" push -q origin v0.2.0
g -C "$clone" tag -d v0.2.0 >/dev/null
run_script "$all_bin" "$clone" 0.2.0 12 "$notes"
assert_status_nonzero "tag) v0.2.0 existente termina con error"
assert_output_contains "tag) el mensaje indica que el tag ya existe" "ya existe"
assert_no_effects "tag existente"

new_fixture v-changelog
run_script "$all_bin" "$clone" 0.2.0 12 "$work_root/no-existe.md"
assert_status_nonzero "changelog) fichero ausente termina con error"
assert_output_contains "changelog) ausente: el mensaje cita el fichero de CHANGELOG" "fichero de CHANGELOG"
assert_no_effects "changelog ausente"
run_script "$all_bin" "$clone" 0.2.0 12 "$empty_notes"
assert_status_nonzero "changelog) fichero vacío termina con error"
assert_output_contains "changelog) vacío: el mensaje cita el fichero de CHANGELOG" "fichero de CHANGELOG"
assert_no_effects "changelog vacío"

new_fixture v-tools
run_script "$no_gh_bin" "$clone" 0.2.0 12 "$notes"
assert_status_nonzero "herramientas) sin gh termina con error"
assert_output_contains "herramientas) el mensaje nombra gh" '"gh"'
assert_no_effects "sin gh"
run_script "$no_uv_bin" "$clone" 0.2.0 12 "$notes"
assert_status_nonzero "herramientas) sin uv termina con error"
assert_output_contains "herramientas) el mensaje nombra uv" '"uv"'
assert_no_effects "sin uv"

# ============================================================================
# 1.2 Rama desde develop con main integrado, versiones y CHANGELOG
# ============================================================================

# line_of <fichero> <texto>: nº de la primera línea que empieza por <texto> (0 si no está).
line_of() {
  awk -v t="$2" 'index($0, t) == 1 { print NR; found = 1; exit } END { if (!found) print 0 }' "$1"
}

new_fixture happy
develop_head="$(g -C "$clone" rev-parse origin/develop)"
main_head="$(g -C "$clone" rev-parse origin/main)"
# Desde un subdirectorio y con la ruta del fichero de notas relativa.
run_script "$all_bin" "$clone/front" 0.2.0 12 ../../../notas.md
assert_status_zero "feliz) la release termina en éxito"
check "feliz) existe la rama local release/0.2.0" local_branch_exists release/0.2.0
check "feliz) la rama contiene la cabeza de origin/develop" g -C "$clone" merge-base --is-ancestor "$develop_head" release/0.2.0
check "feliz) la rama contiene el commit exclusivo de origin/main" g -C "$clone" merge-base --is-ancestor "$main_head" release/0.2.0
rel="$work_root/happy/release"
mkdir -p "$rel"
g -C "$clone" show release/0.2.0:front/package.json >"$rel/package.json" 2>/dev/null || true
g -C "$clone" show release/0.2.0:back/pyproject.toml >"$rel/pyproject.toml" 2>/dev/null || true
g -C "$clone" show release/0.2.0:back/uv.lock >"$rel/uv.lock" 2>/dev/null || true
g -C "$clone" show release/0.2.0:CHANGELOG.md >"$rel/CHANGELOG.md" 2>/dev/null || true
assert_file_contains "feliz) front/package.json declara 0.2.0" "$rel/package.json" '"version": "0.2.0",'
assert_file_contains "feliz) solo cambia el primer \"version\" de package.json" "$rel/package.json" '"version": "9.9.9"'
check "feliz) package.json no conserva 0.1.0" bash -c "! grep -q '0\.1\.0' '$rel/package.json'"
assert_file_contains "feliz) back/pyproject.toml declara 0.2.0 en [project]" "$rel/pyproject.toml" 'version = "0.2.0"'
assert_file_contains "feliz) no toca version de otras secciones de pyproject" "$rel/pyproject.toml" 'version = "9.9.9"'
check "feliz) pyproject.toml no conserva 0.1.0" bash -c "! grep -q '0\.1\.0' '$rel/pyproject.toml'"
assert_called "feliz) invoca uv lock en back/" "uv lock @ $clone/back"
assert_file_contains "feliz) back/uv.lock actualizado en la rama" "$rel/uv.lock" "# uv lock simulado"
h_new="$(line_of "$rel/CHANGELOG.md" "## [0.2.0] - 2026-12-30")"
h_body="$(line_of "$rel/CHANGELOG.md" "- Script de releases.")"
h_old="$(line_of "$rel/CHANGELOG.md" "## [0.1.0] - 2026-12-29")"
l_new="$(line_of "$rel/CHANGELOG.md" "[0.2.0]: https://github.com/example/turnix/releases/tag/v0.2.0")"
l_old="$(line_of "$rel/CHANGELOG.md" "[0.1.0]: ")"
if [[ "$h_new" -gt 0 && "$h_new" -lt "$h_body" && "$h_body" -lt "$h_old" ]]; then
  pass "feliz) CHANGELOG: sección ## [0.2.0] - 2026-12-30 con las notas antes de ## [0.1.0]"
else
  fail "feliz) CHANGELOG: sección ## [0.2.0] - 2026-12-30 con las notas antes de ## [0.1.0] ($h_new/$h_body/$h_old)"
fi
if [[ "$l_new" -gt 0 && "$l_new" -lt "$l_old" ]]; then
  pass "feliz) CHANGELOG: enlace [0.2.0] antes del enlace [0.1.0]"
else
  fail "feliz) CHANGELOG: enlace [0.2.0] antes del enlace [0.1.0] ($l_new/$l_old)"
fi
assert_file_contains "feliz) CHANGELOG conserva la cabecera" "$rel/CHANGELOG.md" "# Changelog"
subjects="$({ g -C "$clone" log --first-parent --format=%s "$develop_head..release/0.2.0" 2>/dev/null || true; } | tr '\n' '|')"
expected="#12 :: CHANGELOG de la versión 0.2.0|#12 :: Versión 0.2.0|Merge main en release/0.2.0|"
if [[ "$subjects" == "$expected" ]]; then
  pass "feliz) commits #12 :: Versión 0.2.0 y #12 :: CHANGELOG de la versión 0.2.0 tras el merge de main"
else
  fail "feliz) commits de la rama ('$subjects', se esperaba '$expected')"
fi
version_files="$({ g -C "$clone" show --format= --name-only release/0.2.0~1 2>/dev/null || true; } | sort | tr '\n' ' ')"
if [[ "$version_files" == "back/pyproject.toml back/uv.lock front/package.json " ]]; then
  pass "feliz) el commit de versión incluye package.json, pyproject.toml y uv.lock"
else
  fail "feliz) el commit de versión incluye package.json, pyproject.toml y uv.lock ('$version_files')"
fi
check "feliz) el árbol de trabajo queda limpio" test -z "$(g -C "$clone" status --porcelain)"

new_fixture conflict conflict
run_script "$all_bin" "$clone" 0.2.0 12 "$notes"
assert_status_nonzero "conflicto) termina con error"
assert_output_contains "conflicto) el mensaje indica el conflicto" "conflicto"
assert_output_contains "conflicto) el mensaje nombra el fichero" "conflicto.txt"
check "conflicto) no queda merge a medias" bash -c "! test -e '$clone/.git/MERGE_HEAD'"
check "conflicto) el árbol de trabajo queda limpio" test -z "$(g -C "$clone" status --porcelain)"
assert_no_effects "conflicto"
check "conflicto) release/0.2.0 no existe en el remoto" bash -c "! '$git_bin' --git-dir='$remote' show-ref --verify --quiet refs/heads/release/0.2.0"

new_fixture uv-fail
FAKE_UV_FAIL=1 run_script "$all_bin" "$clone" 0.2.0 12 "$notes"
assert_status_nonzero "uv) uv lock fallido termina con error"
check "uv) no queda la rama local release/0.2.0" bash -c "! '$git_bin' -C '$clone' show-ref --verify --quiet refs/heads/release/0.2.0"
check "uv) vuelve a la rama inicial" test "$(g -C "$clone" symbolic-ref --short HEAD)" = feature/99-trabajo
check "uv) el árbol de trabajo queda limpio" test -z "$(g -C "$clone" status --porcelain)"
assert_not_called "uv) no hace push" "git push"
assert_not_called "uv) no crea PRs" "gh pr create"

new_fixture no-changelog no-changelog
run_script "$all_bin" "$clone" 0.2.0 12 "$notes"
assert_status_zero "sin-changelog) la release termina en éxito"
g -C "$clone" show release/0.2.0:CHANGELOG.md >"$work_root/no-changelog/CHANGELOG.md" 2>/dev/null || true
assert_file_contains "sin-changelog) crea CHANGELOG.md con la cabecera" "$work_root/no-changelog/CHANGELOG.md" "Keep a Changelog"
assert_file_contains "sin-changelog) con la sección 0.2.0" "$work_root/no-changelog/CHANGELOG.md" "## [0.2.0] - 2026-12-30"
assert_file_contains "sin-changelog) y el enlace 0.2.0" "$work_root/no-changelog/CHANGELOG.md" "[0.2.0]: https://github.com/example/turnix/releases/tag/v0.2.0"

# ============================================================================
# 1.3 Push y PRs contra main y develop
# ============================================================================

new_fixture prs
run_script "$all_bin" "$clone" 0.2.0 12 "$notes"
assert_status_zero "prs) la release termina en éxito"
check "prs) release/0.2.0 existe en el remoto" remote_branch_exists release/0.2.0
check "prs) el remoto tiene la misma cabeza que la rama local" \
  test "$(g --git-dir="$remote" rev-parse refs/heads/release/0.2.0 2>/dev/null)" = "$(g -C "$clone" rev-parse release/0.2.0 2>/dev/null)"
assert_called "prs) hace push -u de release/0.2.0 a origin" "git push -u origin release/0.2.0"
assert_not_called "prs) nunca usa --force" "--force"
check "prs) nunca usa push -f" bash -c "! grep -E '^git push.* (-f|--force-with-lease)' '$log'"
assert_not_called "prs) nunca hace gh pr merge" "gh pr merge"
pr_calls="$(grep -c '^gh pr create' "$log" || true)"
if [[ "$pr_calls" == 2 ]]; then pass "prs) gh pr create se invoca dos veces"; else fail "prs) gh pr create se invoca dos veces ($pr_calls)"; fi
check "prs) PR contra main titulada #12 :: Release 0.2.0" \
  grep -qE '^gh pr create --base main --head release/0\.2\.0 --title #12 :: Release 0\.2\.0 --body-file ' "$log"
check "prs) PR contra develop titulada #12 :: Release 0.2.0 en develop" \
  grep -qE '^gh pr create --base develop --head release/0\.2\.0 --title #12 :: Release 0\.2\.0 en develop --body-file ' "$log"
assert_output_contains "prs) muestra la URL de la PR contra main" "https://github.com/example/turnix/pull/1"
assert_output_contains "prs) muestra la URL de la PR contra develop" "https://github.com/example/turnix/pull/2"
for n in 1 2; do
  body="$fake_dir/pr-body-$n.md"
  assert_file_contains "prs) cuerpo $n: sección del CHANGELOG" "$body" "- Script de releases."
  assert_file_contains "prs) cuerpo $n: referencia a la issue" "$body" "Refs #12"
  assert_file_contains "prs) cuerpo $n: pide «Create a merge commit»" "$body" "Create a merge commit"
  assert_file_contains "prs) cuerpo $n: orden de merge (primero main)" "$body" "primero la PR contra \`main\`"
  check "prs) cuerpo $n: no incluye la sección 0.1.0" bash -c "! grep -q 'Primera versión' '$body'"
done
check "prs) vuelve a la rama inicial" test "$(g -C "$clone" symbolic-ref --short HEAD)" = feature/99-trabajo
check "prs) el árbol de trabajo queda limpio" test -z "$(g -C "$clone" status --porcelain)"

# ============================================================================
# 1.4 Subcomando tag: tag y GitHub Release tras el merge en main
# ============================================================================

# merge_release_into_main: simula el merge de la PR release/0.2.0 → main en el remoto.
merge_release_into_main() {
  local helper="$work_root/$1-helper"
  g clone -q "$remote" "$helper"
  g -C "$helper" checkout -q main
  g -C "$helper" merge -q --no-ff -m "Merge pull request #1 from example/release/0.2.0" origin/release/0.2.0
  g -C "$helper" push -q origin main
}

new_fixture tag-ok
run_script "$all_bin" "$clone" 0.2.0 12 "$notes"
merge_release_into_main tag-ok
main_sha="$(g --git-dir="$remote" rev-parse refs/heads/main)"
FAKE_PR_MERGED=1 run_script "$all_bin" "$clone/back" tag 0.2.0
assert_status_zero "tag) con la PR mergeada termina en éxito"
assert_called "tag) comprueba la PR mergeada de release/0.2.0 contra main" \
  "gh pr list --head release/0.2.0 --base main --state merged"
check "tag) gh release create v0.2.0 --target <sha completo de origin/main> --title v0.2.0" \
  grep -qE "^gh release create v0\.2\.0 --target $main_sha --title v0\.2\.0 --notes-file " "$log"
assert_file_contains "tag) las notas son la sección 0.2.0 del CHANGELOG de main" "$fake_dir/release-notes.md" "- Script de releases."
check "tag) las notas no incluyen el título de la sección" bash -c "! grep -qF '## [0.2.0]' '$fake_dir/release-notes.md'"
check "tag) las notas no incluyen la sección 0.1.0" bash -c "! grep -q 'Primera versión' '$fake_dir/release-notes.md'"
assert_not_called "tag) no hace push" "git push"
assert_not_called "tag) no hace merge de PRs" "gh pr merge"

new_fixture tag-open
run_script "$all_bin" "$clone" 0.2.0 12 "$notes"
FAKE_PR_MERGED=0 run_script "$all_bin" "$clone" tag 0.2.0
assert_status_nonzero "tag) con la PR abierta termina con error"
assert_output_contains "tag) PR abierta: indica que primero hay que mergear la PR en main" "mergear la PR"
assert_not_called "tag) PR abierta: no crea la release" "gh release create"
assert_not_called "tag) PR abierta: no hace push" "git push"

new_fixture tag-nosection
FAKE_PR_MERGED=1 run_script "$all_bin" "$clone" tag 0.2.0
assert_status_nonzero "tag) sin sección 0.2.0 en el CHANGELOG de main termina con error"
assert_output_contains "tag) sin sección: el mensaje cita el CHANGELOG" "CHANGELOG"
assert_not_called "tag) sin sección: no crea la release" "gh release create"

new_fixture tag-exists
g -C "$clone" tag v0.2.0 origin/main
g -C "$clone" push -q origin v0.2.0
g -C "$clone" tag -d v0.2.0 >/dev/null
FAKE_PR_MERGED=1 run_script "$all_bin" "$clone" tag 0.2.0
assert_status_nonzero "tag) tag existente termina con error"
assert_output_contains "tag) tag existente: el mensaje indica que ya existe" "ya existe"
assert_not_called "tag) tag existente: no crea la release" "gh release create"
assert_not_called "tag) tag existente: no consulta PRs" "gh pr list"

run_script "$all_bin" "$clone" tag 0.2
assert_status_nonzero "tag) versión 0.2 termina con error"
assert_output_contains "tag) versión 0.2: el mensaje cita X.Y.Z" "X.Y.Z"
assert_not_called "tag) versión 0.2: no crea la release" "gh release create"

run_script "$no_gh_bin" "$clone" tag 0.2.0
assert_status_nonzero "tag) sin gh termina con error"
assert_output_contains "tag) sin gh: el mensaje nombra gh" '"gh"'

printf '\n%d ok, %d fallos\n' "$passes" "$failures"
[[ "$failures" -eq 0 ]]
