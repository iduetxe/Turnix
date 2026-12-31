#!/usr/bin/env bash
# Tests de arch/scripts/dev-local.sh (tarea 1.4 y design D12 del cambio
# front-auth).
#
# Uso: bash arch/scripts/tests/dev_local_test.sh
#
# El script se ejecuta con PATH igual a un directorio controlado que contiene
# dobles de docker, uv, pnpm, firebase, curl y ss (más enlaces a las utilidades
# básicas). Los dobles registran sus llamadas en $FAKE_LOG y nunca arrancan
# nada real: los procesos "largos" (back, front, emulador) son bucles de sleep
# que guardan su PID en $FAKE_DIR para comprobar que se paran. XDG_STATE_HOME
# apunta a un directorio temporal, así que no se toca el estado real.
#
# Comportamiento de los dobles (ficheros y variables de entorno):
#   docker  estado del contenedor en $FAKE_DIR/docker-state (absent|stopped|
#           running) y puerto publicado en $FAKE_DIR/docker-port;
#           "exec -i ... psql" imprime FAKE_DB_ADMIN (1 = el admin existe);
#           pg_isready falla si FAKE_PG_NOT_READY=1; "logs" imprime un FATAL simulado.
#   curl    las URLs de salud responden 0; accounts:lookup imprime un usuario si
#           FAKE_EMU_ADMIN=1 o tras create-superadmin; accounts:update guarda el cuerpo (stdin) en
#           $FAKE_DIR/update-body.
#   ss      informa de un proceso escuchando en los puertos de FAKE_BUSY_PORTS.
#   firebase al recibir SIGINT escribe $FAKE_DIR/emulator-exported y termina.
set -euo pipefail

tests_dir="$(cd "${BASH_SOURCE[0]%/*}" && pwd)"
script="$tests_dir/../dev-local.sh"
bash_bin="$(command -v bash)"

work_root="$(mktemp -d)"
cleanup_test() {
  # Por si un escenario falla a medias: no dejar dobles vivos.
  local f
  for f in "$work_root"/fake/*.pid; do
    if [[ -f "$f" ]]; then kill -KILL "$(cat "$f")" 2>/dev/null || true; fi
  done
  rm -rf "$work_root"
}
trap cleanup_test EXIT

base_tools=(cat cp cut dirname grep head ls mkdir rm sed sleep tail tee tr)

make_fakes() {
  local dir="$1"
  shift
  mkdir -p "$dir"
  local tool
  for tool in "${base_tools[@]}"; do ln -s "$(command -v "$tool")" "$dir/$tool"; done

  cat >"$dir/docker" <<FAKE
#!$bash_bin
printf 'docker %s\n' "\$*" >>"\$FAKE_LOG"
state="\$(cat "\$FAKE_DIR/docker-state" 2>/dev/null || printf absent)"
case "\${1:-}" in
  container)
    [[ "\$state" == absent ]] && { printf 'Error: No such container\n' >&2; exit 1; }
    if [[ "\$*" == *PortBindings* ]]; then cat "\$FAKE_DIR/docker-port"
    elif [[ "\$state" == running ]]; then printf 'true\n'
    else printf 'false\n'; fi ;;
  run)
    printf running >"\$FAKE_DIR/docker-state"
    for a in "\$@"; do
      if [[ "\$a" == *:5432 ]]; then printf '%s' "\${a%%:*}" >"\$FAKE_DIR/docker-port"; fi
    done
    printf 'abc123\n' ;;
  start) printf running >"\$FAKE_DIR/docker-state" ;;
  stop) printf stopped >"\$FAKE_DIR/docker-state" ;;
  rm) printf absent >"\$FAKE_DIR/docker-state" ;;
  logs) printf 'FATAL:  fallo simulado de Postgres\n' ;;
  exec)
    if [[ "\$*" == *pg_isready* && "\${FAKE_PG_NOT_READY:-0}" == 1 ]]; then exit 2; fi
    if [[ "\$*" == *psql* ]]; then
      cat >/dev/null
      printf '%s\n' "\${FAKE_DB_ADMIN:-0}"
    fi ;;
esac
exit 0
FAKE

  cat >"$dir/uv" <<FAKE
#!$bash_bin
printf 'uv %s @ %s | DATABASE_URL=%s FIREBASE_AUTH_EMULATOR_HOST=%s GOOGLE_CLOUD_PROJECT=%s\n' \
  "\$*" "\$PWD" "\${DATABASE_URL:-}" "\${FIREBASE_AUTH_EMULATOR_HOST:-}" "\${GOOGLE_CLOUD_PROJECT:-}" >>"\$FAKE_LOG"
case "\$*" in
  *"fastapi dev"*)
    printf '%s' "\$\$" >"\$FAKE_DIR/back.pid"
    while :; do sleep 0.1; done ;;
  *create-superadmin*)
    : >"\$FAKE_DIR/superadmin-created"
    printf 'Enlace para fijar la contraseña: http://127.0.0.1:9099/enlace-falso\n' ;;
esac
exit 0
FAKE

  cat >"$dir/pnpm" <<FAKE
#!$bash_bin
printf 'pnpm %s @ %s | VITE_FIREBASE_AUTH_EMULATOR_URL=%s\n' "\$*" "\$PWD" "\${VITE_FIREBASE_AUTH_EMULATOR_URL:-}" >>"\$FAKE_LOG"
if [[ "\${1:-}" == dev ]]; then
  printf '%s' "\$\$" >"\$FAKE_DIR/front.pid"
  while :; do sleep 0.1; done
fi
exit 0
FAKE

  cat >"$dir/firebase" <<FAKE
#!$bash_bin
printf 'firebase %s @ %s\n' "\$*" "\$PWD" >>"\$FAKE_LOG"
cp firebase.json "\$FAKE_DIR/firebase.json" 2>/dev/null || true
printf '%s' "\$\$" >"\$FAKE_DIR/emulator.pid"
trap 'printf yes >"\$FAKE_DIR/emulator-exported"; exit 0' INT
trap 'exit 0' TERM
while :; do sleep 0.1; done
FAKE

  cat >"$dir/curl" <<FAKE
#!$bash_bin
printf 'curl %s\n' "\$*" >>"\$FAKE_LOG"
case "\$*" in
  *accounts:lookup*)
    cat >/dev/null
    if [[ "\${FAKE_EMU_ADMIN:-0}" == 1 || -f "\$FAKE_DIR/superadmin-created" ]]; then
      printf '{"kind":"x","users":[{"localId":"uid-123","email":"admin@example.com"}]}\n'
    else
      printf '{"kind":"identitytoolkit#GetAccountInfoResponse"}\n'
    fi ;;
  *accounts:update*) cat >"\$FAKE_DIR/update-body"; printf '{}\n' ;;
esac
exit 0
FAKE

  cat >"$dir/ss" <<FAKE
#!$bash_bin
for p in \${FAKE_BUSY_PORTS:-}; do
  if [[ "\$*" == *":\$p"* ]]; then
    printf 'LISTEN 0 511 127.0.0.1:%s 0.0.0.0:* users:(("proceso-ajeno",pid=4242,fd=3))\n' "\$p"
  fi
done
exit 0
FAKE

  chmod +x "$dir"/docker "$dir"/uv "$dir"/pnpm "$dir"/firebase "$dir"/curl "$dir"/ss
  for tool in "$@"; do rm -f "$dir/$tool"; done
}

all_bin="$work_root/bin-all"
no_firebase_bin="$work_root/bin-no-firebase"
make_fakes "$all_bin"
make_fakes "$no_firebase_bin" firebase

fake_dir="$work_root/fake"
state_home="$work_root/state"
state_dir="$state_home/turnix-local"
log="$work_root/calls.log"
out_file="$work_root/output.txt"
failures=0
passes=0

reset_fixture() {
  rm -rf "$fake_dir" "$state_home"
  mkdir -p "$fake_dir"
  : >"$log"
  : >"$out_file"
}

# run_once <bin_dir> [args...]: para errores tempranos; el script debe terminar solo.
run_once() {
  local bin_dir="$1"
  shift
  set +e
  output="$(FAKE_LOG="$log" FAKE_DIR="$fake_dir" XDG_STATE_HOME="$state_home" HOME="$work_root" \
    TURNIX_LOCAL_TIMEOUT="${RUN_TIMEOUT:-5}" TURNIX_LOCAL_POLL_INTERVAL=0.1 PATH="$bin_dir" "$bash_bin" "$script" "$@" 2>&1)"
  status=$?
  set -e
}

# run_until_ready <señal> [args...]: arranca el script en segundo plano, espera a que
# anuncie que está en marcha, le envía la señal y espera a que termine.
run_until_ready() {
  local signal="$1" pid i
  shift
  set -m # sin control de trabajos, bash ignora SIGINT en los procesos en segundo plano
  FAKE_LOG="$log" FAKE_DIR="$fake_dir" XDG_STATE_HOME="$state_home" HOME="$work_root" \
    TURNIX_LOCAL_TIMEOUT=5 TURNIX_LOCAL_POLL_INTERVAL=0.1 PATH="$all_bin" \
    "$bash_bin" "$script" "$@" >"$out_file" 2>&1 &
  pid=$!
  set +m
  ready=0
  for ((i = 0; i < 100; i++)); do
    if grep -q 'Turnix local en marcha' "$out_file"; then ready=1; break; fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 0.1
  done
  kill "-$signal" "$pid" 2>/dev/null || true
  set +e
  wait "$pid"
  status=$?
  set -e
  output="$(cat "$out_file")"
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

assert_ready() {
  if [[ "$ready" -eq 1 ]]; then pass "$1"; else fail "$1 (no llegó a estar en marcha)"; fi
}

assert_output_contains() {
  if [[ "$output" == *"$2"* ]]; then pass "$1"; else fail "$1 (falta '$2')"; fi
}

assert_output_not_contains() {
  if [[ "$output" != *"$2"* ]]; then pass "$1"; else fail "$1 (aparece '$2')"; fi
}

assert_called() {
  if grep -qF -- "$2" "$log"; then pass "$1"; else fail "$1 (no se llamó a '$2')"; fi
}

assert_not_called() {
  if ! grep -qF -- "$2" "$log"; then pass "$1"; else fail "$1 (se llamó a '$2')"; fi
}

assert_call_count() {
  local n
  n="$(grep -cF -- "$2" "$log" || true)"
  if [[ "$n" -eq "$3" ]]; then pass "$1"; else fail "$1 ($n llamadas a '$2', se esperaban $3)"; fi
}

assert_process_gone() {
  local pid_file="$fake_dir/$2.pid"
  if [[ ! -f "$pid_file" ]]; then fail "$1 (no se arrancó $2)"; return; fi
  if ! kill -0 "$(cat "$pid_file")" 2>/dev/null; then pass "$1"; else fail "$1 ($2 sigue vivo)"; fi
}

# --- (a) Falta una herramienta ----------------------------------------------

reset_fixture
run_once "$no_firebase_bin"
assert_status_nonzero "a) sin firebase termina con error"
assert_output_contains "a) el mensaje nombra firebase" '"firebase"'
assert_not_called "a) no arranca nada en docker" "docker run"
assert_not_called "a) no llama a uv" "uv "

# --- (b) Puerto ocupado ------------------------------------------------------

reset_fixture
FAKE_BUSY_PORTS=8000 run_once "$all_bin"
assert_status_nonzero "b) con el 8000 ocupado termina con error"
assert_output_contains "b) el mensaje nombra el puerto" "8000"
assert_output_contains "b) el mensaje nombra el proceso" "proceso-ajeno"
assert_not_called "b) no arranca la BD" "docker run"
assert_not_called "b) no para ningún contenedor" "docker stop"

reset_fixture
printf absent >"$fake_dir/docker-state"
FAKE_BUSY_PORTS=5434 run_once "$all_bin"
assert_status_nonzero "b) BD: con el 5434 ocupado por otro proceso termina con error"
assert_output_contains "b) BD: el mensaje nombra el puerto 5434" "5434"

# --- Postgres no llega a estar listo: se ven sus registros ---------------------

reset_fixture
FAKE_PG_NOT_READY=1 RUN_TIMEOUT=1 run_once "$all_bin"
assert_status_nonzero "BD sin arrancar: termina con error"
assert_output_contains "BD sin arrancar: el error nombra Postgres" "Postgres"
assert_output_contains "BD sin arrancar: muestra los registros del contenedor" "fallo simulado de Postgres"
if grep -qF "fallo simulado de Postgres" "$state_dir/logs/db.log" 2>/dev/null; then
  pass "BD sin arrancar: deja los registros del contenedor en logs/db.log"
else
  fail "BD sin arrancar: deja los registros del contenedor en logs/db.log"
fi
assert_not_called "BD sin arrancar: no aplica migraciones" "alembic"
assert_called "BD sin arrancar: para el contenedor" "docker stop turnix-local-db"

# --- (c) Admin ya existente; contenedor reutilizado; SIGINT -----------------

reset_fixture
printf running >"$fake_dir/docker-state"
printf 5434 >"$fake_dir/docker-port"
FAKE_BUSY_PORTS=5434 FAKE_DB_ADMIN=1 FAKE_EMU_ADMIN=1 run_until_ready INT
assert_ready "c) arranca con el contenedor propio ya en marcha en el 5434"
assert_not_called "c) no crea el contenedor de nuevo" "docker run"
assert_not_called "c) no llama a create-superadmin" "create-superadmin"
assert_called "c) aplica las migraciones" "uv run alembic upgrade head"
assert_called "c) consulta el emulador" "accounts:lookup"
assert_called "c) comprueba en la BD el email vinculado al uid del emulador" "-v email=admin@example.com -v uid=uid-123"
assert_output_contains "c) imprime la URL del front (localhost, origen admitido por CORS)" "http://localhost:5173"
assert_output_contains "c) imprime la URL del back" "http://127.0.0.1:8000"
assert_output_contains "c) imprime la URL de la interfaz del emulador" "http://127.0.0.1:4000"
assert_output_contains "c) imprime el usuario" "admin@example.com"
# (f) con SIGINT
assert_process_gone "f) SIGINT: el back se para" back
assert_process_gone "f) SIGINT: el front se para" front
assert_process_gone "f) SIGINT: el emulador se para" emulator
if [[ -f "$fake_dir/emulator-exported" ]]; then pass "f) SIGINT: el emulador recibe SIGINT (exporta)"; else fail "f) SIGINT: el emulador recibe SIGINT (exporta)"; fi
assert_called "f) SIGINT: para el contenedor de la BD" "docker stop turnix-local-db"

# --- (d) Admin inexistente; contenedor nuevo; contraseña; SIGTERM -----------

reset_fixture
TURNIX_LOCAL_ADMIN_PASSWORD='s3cr3t-"x' run_until_ready TERM
assert_ready "d) arranca creando el contenedor"
assert_call_count "d) llama a create-superadmin una vez" "create-superadmin" 1
assert_called "d) con admin@example.com y el nombre por defecto" 'create-superadmin --email admin@example.com --name Administrador'
assert_called "d) create-superadmin usa el emulador" "FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 GOOGLE_CLOUD_PROJECT=demo-turnix"
assert_output_contains "d) imprime el enlace para fijar la contraseña" "enlace-falso"
assert_called "d) fija la contraseña en el emulador" "accounts:update"
if [[ -f "$fake_dir/update-body" ]] && grep -qF 's3cr3t-\"x' "$fake_dir/update-body"; then
  pass "d) la contraseña viaja (escapada) en el cuerpo por stdin"
else
  fail "d) la contraseña viaja (escapada) en el cuerpo por stdin"
fi
assert_output_not_contains "d) la contraseña no se imprime" "s3cr3t"
assert_not_called "d) la contraseña no aparece en la línea de órdenes" "s3cr3t"
assert_called "d) el emulador es demo-turnix con solo auth" "firebase emulators:start --only auth --project demo-turnix"
assert_not_called "d) sin datos exportados no usa --import" "--import"
assert_called "d) exporta al salir" "--export-on-exit $state_dir/emulator-data"
if grep -q '"port": *9099' "$fake_dir/firebase.json" 2>/dev/null && grep -q '"port": *4000' "$fake_dir/firebase.json"; then
  pass "d) firebase.json generado con auth en 9099 e interfaz en 4000"
else
  fail "d) firebase.json generado con auth en 9099 e interfaz en 4000"
fi
assert_called "d) back con fastapi dev en el 8000" "uv run fastapi dev src/turnix_back/main.py --port 8000"
assert_called "d) front contra el emulador" "pnpm dev --port 5173 --strictPort @"
assert_called "d) front con VITE_FIREBASE_AUTH_EMULATOR_URL" "VITE_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099"
if [[ -f "$state_dir/logs/back.log" && -f "$state_dir/logs/front.log" && -f "$state_dir/logs/emulator.log" ]]; then pass "d) deja registros en el directorio de estado"; else fail "d) deja registros en el directorio de estado"; fi
# (f) con SIGTERM
assert_process_gone "f) SIGTERM: el back se para" back
assert_process_gone "f) SIGTERM: el front se para" front
assert_process_gone "f) SIGTERM: el emulador se para" emulator
assert_called "f) SIGTERM: para el contenedor de la BD" "docker stop turnix-local-db"

# Admin solo en la BD (falta en el emulador) → también se crea.
reset_fixture
printf stopped >"$fake_dir/docker-state"
printf 5434 >"$fake_dir/docker-port"
FAKE_DB_ADMIN=1 FAKE_EMU_ADMIN=0 run_until_ready INT
assert_called "d) contenedor parado: lo arranca" "docker start turnix-local-db"
assert_call_count "d) falta en el emulador: llama a create-superadmin" "create-superadmin" 1

# --- (e) TURNIX_LOCAL_DB_PORT -------------------------------------------------

reset_fixture
TURNIX_LOCAL_DB_PORT=6543 FAKE_DB_ADMIN=1 FAKE_EMU_ADMIN=1 run_until_ready INT
assert_ready "e) arranca con otro puerto de BD"
assert_called "e) el contenedor publica el puerto" "-p 6543:5432"
assert_called "e) con volumen persistente" "-v turnix-local-db-data:/var/lib/postgresql/data"
assert_called "e) DATABASE_URL usa el puerto" "DATABASE_URL=postgresql+pg8000://turnix:turnix@localhost:6543/turnix"

reset_fixture
printf stopped >"$fake_dir/docker-state"
printf 5434 >"$fake_dir/docker-port"
TURNIX_LOCAL_DB_PORT=6543 run_once "$all_bin"
assert_status_nonzero "e) contenedor existente con otro puerto: termina con error"
assert_output_contains "e) el mensaje sugiere --reset" "--reset"

# --- (g) --reset ---------------------------------------------------------------

reset_fixture
printf stopped >"$fake_dir/docker-state"
printf 5434 >"$fake_dir/docker-port"
mkdir -p "$state_dir/emulator-data/auth_export"
printf '{}' >"$state_dir/emulator-data/firebase-export-metadata.json"
run_until_ready INT --reset
assert_ready "g) --reset arranca de cero"
assert_called "g) borra el contenedor" "docker rm -f turnix-local-db"
assert_called "g) borra el volumen" "docker volume rm -f turnix-local-db-data"
assert_not_called "g) tras borrar los datos del emulador no usa --import" "--import"
assert_called "g) recrea el contenedor" "docker run"
assert_call_count "g) recrea el admin" "create-superadmin" 1
if [[ ! -e "$state_dir/emulator-data/firebase-export-metadata.json" ]]; then pass "g) borra los datos del emulador"; else fail "g) borra los datos del emulador"; fi

# Con datos exportados (sin --reset) se importan.
reset_fixture
mkdir -p "$state_dir/emulator-data"
printf '{}' >"$state_dir/emulator-data/firebase-export-metadata.json"
FAKE_DB_ADMIN=1 FAKE_EMU_ADMIN=1 run_until_ready INT
assert_called "g) con datos exportados usa --import" "--import $state_dir/emulator-data"

# --- --help ---------------------------------------------------------------------

reset_fixture
run_once "$all_bin" --help
if [[ "$status" -eq 0 ]]; then pass "--help termina con 0"; else fail "--help termina con 0"; fi
assert_output_contains "--help muestra el uso" "Uso:"
assert_not_called "--help no arranca nada" "docker"

reset_fixture
run_once "$all_bin" --desconocida
assert_status_nonzero "opción desconocida termina con error"

printf '\n%d ok, %d fallos\n' "$passes" "$failures"
[[ "$failures" -eq 0 ]]
