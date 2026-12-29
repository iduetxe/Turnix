#!/usr/bin/env bash
# Tests de arch/scripts/deploy-back.sh (spec api-deployment, design D9 de
# back-skeleton) con docker, gcloud y git falsos en un PATH controlado.
#
# Uso: bash arch/scripts/tests/deploy_back_test.sh
#
# Las herramientas falsas registran cada invocación ("<herramienta> <args>") en
# $FAKE_LOG. Comportamiento controlable por variables de entorno:
#   FAKE_DOCKER_BUILD_FAIL=1  docker build termina con 1
#   FAKE_GIT_SHA              salida de git rev-parse --short HEAD (por defecto abc1234)
# El script se ejecuta con PATH igual a un directorio que solo contiene las
# herramientas falsas elegidas, así que no puede depender de otros binarios.
set -euo pipefail

tests_dir="$(cd "${BASH_SOURCE[0]%/*}" && pwd)"
script="$tests_dir/../deploy-back.sh"
repo_root="$(cd "$tests_dir/../../.." && pwd)"
bash_bin="$(command -v bash)"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT

make_fake() {
  # make_fake <dir> <herramienta>
  cat >"$1/$2" <<FAKE
#!$bash_bin
printf '%s %s\n' "$2" "\$*" >>"\$FAKE_LOG"
if [[ "$2" == docker && "\${1:-}" == build && "\${FAKE_DOCKER_BUILD_FAIL:-0}" == 1 ]]; then
  printf 'error de build simulado\n' >&2
  exit 1
fi
if [[ "$2" == git && "\$*" == *"rev-parse --short HEAD"* ]]; then
  printf '%s\n' "\${FAKE_GIT_SHA:-abc1234}"
fi
exit 0
FAKE
  chmod +x "$1/$2"
}

all_bin="$work_dir/all"
no_docker_bin="$work_dir/no-docker"
no_gcloud_bin="$work_dir/no-gcloud"
mkdir -p "$all_bin" "$no_docker_bin" "$no_gcloud_bin"
for tool in docker gcloud git; do make_fake "$all_bin" "$tool"; done
for tool in gcloud git; do make_fake "$no_docker_bin" "$tool"; done
for tool in docker git; do make_fake "$no_gcloud_bin" "$tool"; done

log="$work_dir/calls.log"
failures=0
passes=0

# run_script <bin_dir> [args...]: deja la salida combinada en $output y el código en $status.
run_script() {
  local bin_dir="$1"
  shift
  : >"$log"
  set +e
  output="$(FAKE_LOG="$log" PATH="$bin_dir" "$bash_bin" "$script" "$@" 2>&1)"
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

assert_status_nonzero() {
  if [[ "$status" -ne 0 ]]; then pass "$1"; else fail "$1 (código 0)"; fi
}

assert_status_zero() {
  if [[ "$status" -eq 0 ]]; then pass "$1"; else fail "$1 (código $status)"; fi
}

assert_output_contains() {
  if [[ "$output" == *"$2"* ]]; then pass "$1"; else fail "$1 (falta '$2')"; fi
}

assert_no_calls() {
  if [[ ! -s "$log" ]]; then pass "$1"; else fail "$1 (hubo llamadas)"; fi
}

assert_not_called() {
  if ! grep -q "^$2" "$log"; then pass "$1"; else fail "$1 (se llamó a '$2')"; fi
}

assert_line() {
  # assert_line <descripción> <nº de línea> <llamada exacta>
  local actual
  actual="$(sed -n "${2}p" "$log")"
  if [[ "$actual" == "$3" ]]; then pass "$1"; else fail "$1 (línea $2: '$actual', se esperaba '$3')"; fi
}

image="europe-southwest1-docker.pkg.dev/turnix-dev-example/turnix-dev-images/back"

# (a) Sin argumentos: error, uso y ninguna herramienta invocada.
run_script "$all_bin"
assert_status_nonzero "a) sin argumentos termina con error"
assert_output_contains "a) sin argumentos muestra el uso" "Uso:"
assert_no_calls "a) sin argumentos no invoca docker, gcloud ni git"

# (a') Un solo argumento: igual que sin argumentos.
run_script "$all_bin" turnix-dev-example
assert_status_nonzero "a') solo project_id termina con error"
assert_output_contains "a') solo project_id muestra el uso" "Uso:"
assert_no_calls "a') solo project_id no invoca herramientas"

# (b) Sin docker en el PATH: error que nombra docker, sin gcloud.
run_script "$no_docker_bin" turnix-dev-example europe-southwest1 3f2c1ab
assert_status_nonzero "b) sin docker termina con error"
assert_output_contains "b) el mensaje nombra docker" "docker"
assert_not_called "b) sin docker no invoca gcloud" "gcloud"

# (c) Sin gcloud en el PATH: error que nombra gcloud, sin build.
run_script "$no_gcloud_bin" turnix-dev-example europe-southwest1 3f2c1ab
assert_status_nonzero "c) sin gcloud termina con error"
assert_output_contains "c) el mensaje nombra gcloud" "gcloud"
assert_not_called "c) sin gcloud no invoca docker" "docker"

# (d) Build fallido: error, sin push ni gcloud run.
FAKE_DOCKER_BUILD_FAIL=1 run_script "$all_bin" turnix-dev-example europe-southwest1 3f2c1ab
assert_status_nonzero "d) build fallido termina con error"
assert_not_called "d) build fallido no hace docker push" "docker push"
assert_not_called "d) build fallido no invoca gcloud run" "gcloud run"

# (e) Caso feliz con versión: build, push y update en ese orden.
run_script "$all_bin" turnix-dev-example europe-southwest1 3f2c1ab
assert_status_zero "e) publicación correcta termina en éxito"
assert_line "e) 1º docker build linux/amd64 con APP_VERSION sobre back/" 1 \
  "docker build --platform linux/amd64 --build-arg APP_VERSION=3f2c1ab -t $image:3f2c1ab $repo_root/back"
assert_line "e) 2º docker push de la etiqueta" 2 "docker push $image:3f2c1ab"
assert_line "e) 3º gcloud run services update del back" 3 \
  "gcloud run services update turnix-dev-back --image $image:3f2c1ab --region europe-southwest1 --project turnix-dev-example"
assert_line "e) no hay más llamadas" 4 ""
assert_not_called "e) con versión explícita no consulta git" "git"
assert_output_contains "e) informa de la imagen publicada" "$image:3f2c1ab"

# (f) Sin versión: usa git rev-parse --short HEAD.
FAKE_GIT_SHA=9e8d7c6 run_script "$all_bin" turnix-dev-example europe-southwest1
assert_status_zero "f) sin versión termina en éxito"
assert_line "f) 1º consulta el commit corto" 1 "git -C $repo_root rev-parse --short HEAD"
assert_line "f) 2º build con la versión del commit" 2 \
  "docker build --platform linux/amd64 --build-arg APP_VERSION=9e8d7c6 -t $image:9e8d7c6 $repo_root/back"
assert_line "f) 3º push" 3 "docker push $image:9e8d7c6"
assert_line "f) 4º update" 4 \
  "gcloud run services update turnix-dev-back --image $image:9e8d7c6 --region europe-southwest1 --project turnix-dev-example"

# (g) Versión no válida como etiqueta de Docker: error sin invocar herramientas.
run_script "$all_bin" turnix-dev-example europe-southwest1 'v1/../x'
assert_status_nonzero "g) versión no válida termina con error"
assert_output_contains "g) el mensaje nombra la versión" "versión"
assert_no_calls "g) versión no válida no invoca herramientas"

printf '\n%d ok, %d fallos\n' "$passes" "$failures"
[[ "$failures" -eq 0 ]]
