#!/usr/bin/env bash
# Arranca Turnix completo en local con un solo comando (tarea 1.4 y design D12
# del cambio front-auth): Postgres en Docker, migraciones, emulador de Firebase
# Auth, superadministrador local, back y front. No toca ningún recurso real.
#
# Uso:
#   arch/scripts/dev-local.sh [--reset] [--help]
#
# Variables de entorno (todas opcionales):
#   TURNIX_LOCAL_DB_PORT         puerto local de Postgres (por defecto 5434).
#   TURNIX_LOCAL_DB_CONTAINER    nombre del contenedor (por defecto turnix-local-db);
#                                el volumen es <contenedor>-data.
#   TURNIX_LOCAL_ADMIN_EMAIL     email del superadministrador (admin@example.com).
#   TURNIX_LOCAL_ADMIN_NAME      nombre del superadministrador (Administrador).
#   TURNIX_LOCAL_ADMIN_PASSWORD  si se define, se fija como contraseña del
#                                superadministrador en el emulador (nunca se imprime).
#   TURNIX_LOCAL_TIMEOUT         segundos de espera por cada pieza (por defecto 120).
#   TURNIX_LOCAL_POLL_INTERVAL   segundos entre comprobaciones (por defecto 1).
#
# Estado (fuera del repositorio): ${XDG_STATE_HOME:-$HOME/.local/state}/turnix-local
#   logs/           registros de back, front, emulador, migraciones, superadmin y
#                   BD (db.log, volcado de docker logs si Postgres no arranca)
#   emulator/       firebase.json generado para el emulador
#   emulator-data/  cuentas del emulador (--import / --export-on-exit)
#
# Ctrl+C (SIGINT) o SIGTERM paran front, back, emulador (con SIGINT, para que
# exporte sus datos) y el contenedor de la BD.
set -euo pipefail

usage() {
  local name="${0##*/}"
  cat <<EOF
Uso:
  $name [--reset]
      Arranca en local Postgres (Docker), migraciones, emulador de Firebase Auth,
      superadministrador, back (8000) y front (5173). Ctrl+C lo para todo.
  $name --reset
      Antes de arrancar, borra los datos del emulador y el contenedor y el volumen
      de la BD, y arranca de cero (el superadministrador se vuelve a crear).
  $name --help
      Muestra esta ayuda.

Variables: TURNIX_LOCAL_DB_PORT (5434), TURNIX_LOCAL_DB_CONTAINER (turnix-local-db),
TURNIX_LOCAL_ADMIN_EMAIL (admin@example.com), TURNIX_LOCAL_ADMIN_NAME (Administrador),
TURNIX_LOCAL_ADMIN_PASSWORD (opcional), TURNIX_LOCAL_TIMEOUT (120).
Registros y datos: \${XDG_STATE_HOME:-\$HOME/.local/state}/turnix-local
EOF
}

die() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

info() {
  printf '==> %s\n' "$1"
}

# --- Configuración -----------------------------------------------------------

repo_root="$(cd "${BASH_SOURCE[0]%/*}/../.." && pwd)"
back_dir="$repo_root/back"
front_dir="$repo_root/front"

db_port="${TURNIX_LOCAL_DB_PORT:-5434}"
db_container="${TURNIX_LOCAL_DB_CONTAINER:-turnix-local-db}"
db_volume="${db_container}-data"
db_user=turnix
db_name=turnix
database_url="postgresql+pg8000://turnix:turnix@localhost:${db_port}/turnix"

admin_email="$(printf '%s' "${TURNIX_LOCAL_ADMIN_EMAIL:-admin@example.com}" | tr '[:upper:]' '[:lower:]')"
admin_name="${TURNIX_LOCAL_ADMIN_NAME:-Administrador}"

firebase_project=demo-turnix
auth_port=9099
ui_port=4000
back_port=8000
front_port=5173
auth_host="127.0.0.1:${auth_port}"
auth_url="http://${auth_host}"
identity_url="${auth_url}/identitytoolkit.googleapis.com/v1/projects/${firebase_project}"
back_url="http://127.0.0.1:${back_port}"
# El front se abre en localhost: es el origen que el back admite por CORS.
front_url="http://localhost:${front_port}"
ui_url="http://127.0.0.1:${ui_port}"

timeout="${TURNIX_LOCAL_TIMEOUT:-120}"
poll="${TURNIX_LOCAL_POLL_INTERVAL:-1}"

state_dir="${XDG_STATE_HOME:-$HOME/.local/state}/turnix-local"
log_dir="$state_dir/logs"
db_log="$log_dir/db.log"
emulator_dir="$state_dir/emulator"
emulator_data="$state_dir/emulator-data"

reset=0

# PIDs (y grupos de procesos) de lo que arranca este script.
back_pid=
front_pid=
emulator_pid=
db_started=0
cleaned=0

# --- Argumentos ----------------------------------------------------------------

while [[ $# -gt 0 ]]; do
  case "$1" in
    --reset) reset=1 ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      die "opción desconocida: \"$1\"."
      ;;
  esac
  shift
done

if [[ ! "$db_port" =~ ^[0-9]+$ ]]; then
  die "TURNIX_LOCAL_DB_PORT debe ser un número de puerto (valor: \"$db_port\")."
fi
# El email viaja en JSON y en SQL: sin comillas, barras ni espacios.
if [[ ! "$admin_email" =~ ^[^[:space:]\"\'\\@]+@[^[:space:]\"\'\\@]+$ ]]; then
  die "TURNIX_LOCAL_ADMIN_EMAIL no es un email válido: \"$admin_email\"."
fi

# --- Utilidades ------------------------------------------------------------------

require_tools() {
  local tool
  for tool in "$@"; do
    if ! command -v "$tool" >/dev/null 2>&1; then
      die "no se encuentra \"$tool\" en el PATH; instálalo antes de arrancar Turnix en local."
    fi
  done
}

port_in_use() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    [[ -n "$(ss -Hltn "sport = :$port" 2>/dev/null)" ]]
  elif command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1
  else
    (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null
  fi
}

# Describe quién escucha en el puerto (proceso o contenedor), si se puede saber.
port_owner() {
  local port="$1" owner=
  if command -v ss >/dev/null 2>&1; then
    owner="$(ss -Hltnp "sport = :$port" 2>/dev/null |
      sed -n 's/.*users:(("\([^"]*\)",pid=\([0-9]*\).*/\1 (PID \2)/p' | head -n 1)"
  elif command -v lsof >/dev/null 2>&1; then
    owner="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null |
      sed -n '2s/^\([^ ]*\) *\([0-9]*\).*/\1 (PID \2)/p')"
  fi
  if [[ -z "$owner" ]]; then
    owner="$(docker ps --filter "publish=$port" --format '{{.Names}}' 2>/dev/null | head -n 1)"
    [[ -n "$owner" ]] && owner="contenedor Docker $owner"
  fi
  printf '%s' "${owner:-proceso desconocido}"
}

check_port_free() {
  local port="$1" what="$2"
  if port_in_use "$port"; then
    die "el puerto $port ($what) está ocupado por $(port_owner "$port"); páralo antes de arrancar Turnix en local."
  fi
}

# absent | running | stopped
container_state() {
  local running
  if ! running="$(docker container inspect -f '{{.State.Running}}' "$db_container" 2>/dev/null)"; then
    printf absent
  elif [[ "$running" == true ]]; then
    printf running
  else
    printf stopped
  fi
}

container_port() {
  docker container inspect -f '{{(index (index .HostConfig.PortBindings "5432/tcp") 0).HostPort}}' \
    "$db_container" 2>/dev/null || true
}

# Muestra el final de un registro. Postgres escribe en el contenedor: su registro
# (logs/db.log) se vuelca antes desde docker logs.
show_log_tail() {
  local log="$1"
  if [[ "$log" == "$db_log" ]]; then
    docker logs --tail 50 "$db_container" >"$log" 2>&1 || true
  fi
  tail -n 20 "$log" >&2 2>/dev/null || true
}

# wait_until <descripción> <pid o vacío> <registro> <comando...>
wait_until() {
  local what="$1" pid="$2" log="$3"
  shift 3
  local deadline=$((SECONDS + timeout))
  until "$@" >/dev/null 2>&1; do
    if [[ -n "$pid" ]] && ! kill -0 "$pid" 2>/dev/null; then
      show_log_tail "$log"
      die "$what ha terminado antes de estar listo; revisa $log."
    fi
    if ((SECONDS >= deadline)); then
      show_log_tail "$log"
      die "$what no responde tras ${timeout} s; revisa $log."
    fi
    sleep "$poll"
  done
}

url_ok() {
  curl -fsS -o /dev/null --max-time 2 "$1"
}

db_ready() {
  docker exec "$db_container" pg_isready -U "$db_user" -d "$db_name"
}

# Para un grupo de procesos con la señal dada y espera (con límite) a que termine.
stop_group() {
  local pid="$1" signal="$2" what="$3" deadline
  [[ -n "$pid" ]] || return 0
  kill -0 "$pid" 2>/dev/null || return 0
  info "Parando $what…"
  kill "-$signal" -- "-$pid" 2>/dev/null || kill "-$signal" "$pid" 2>/dev/null || true
  deadline=$((SECONDS + timeout))
  while kill -0 "$pid" 2>/dev/null; do
    if ((SECONDS >= deadline)); then
      kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
      break
    fi
    sleep "$poll"
  done
  wait "$pid" 2>/dev/null || true
}

cleanup() {
  ((cleaned)) && return 0
  cleaned=1
  trap '' INT TERM
  stop_group "$front_pid" TERM "el front"
  stop_group "$back_pid" TERM "el back"
  stop_group "$emulator_pid" INT "el emulador de Auth (exportando sus datos)"
  if ((db_started)); then
    info "Parando el contenedor $db_container…"
    docker stop "$db_container" >/dev/null 2>&1 || true
  fi
}

# --- Comprobaciones previas ------------------------------------------------------

require_tools docker uv pnpm firebase curl

check_port_free "$back_port" "back"
check_port_free "$front_port" "front"
check_port_free "$auth_port" "emulador de Auth"
check_port_free "$ui_port" "interfaz del emulador"

if ((reset)); then
  info "Borrando los datos del emulador y el contenedor y el volumen de la BD…"
  rm -rf "$emulator_data"
  docker rm -f "$db_container" >/dev/null 2>&1 || true
  docker volume rm -f "$db_volume" >/dev/null 2>&1 || true
fi

db_state="$(container_state)"
if [[ "$db_state" != absent ]]; then
  existing_port="$(container_port)"
  if [[ "$existing_port" != "$db_port" ]]; then
    die "el contenedor $db_container ya existe publicado en el puerto ${existing_port:-?}, no en el $db_port; usa TURNIX_LOCAL_DB_PORT=${existing_port:-?} o --reset para recrearlo."
  fi
fi
if port_in_use "$db_port" && [[ "$db_state" != running ]]; then
  die "el puerto $db_port (BD) está ocupado por $(port_owner "$db_port"); usa otro con TURNIX_LOCAL_DB_PORT."
fi

mkdir -p "$log_dir" "$emulator_dir" "$emulator_data"

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# --- 1. Postgres ---------------------------------------------------------------

case "$db_state" in
  running) info "Reutilizando el contenedor $db_container (puerto $db_port)." ;;
  stopped)
    info "Arrancando el contenedor $db_container (puerto $db_port)…"
    docker start "$db_container" >/dev/null
    ;;
  absent)
    info "Creando el contenedor $db_container (Postgres 17, puerto $db_port)…"
    docker run -d --name "$db_container" \
      -e POSTGRES_USER=turnix -e POSTGRES_PASSWORD=turnix -e POSTGRES_DB=turnix \
      -p "$db_port:5432" -v "$db_volume:/var/lib/postgresql/data" postgres:17 >/dev/null
    ;;
esac
db_started=1
wait_until "Postgres" "" "$db_log" db_ready

# --- 2. Dependencias y migraciones ------------------------------------------------

if [[ ! -d "$back_dir/.venv" ]]; then
  info "Instalando dependencias del back (uv sync)…"
  (cd "$back_dir" && uv sync)
fi
if [[ ! -d "$front_dir/node_modules" ]]; then
  info "Instalando dependencias del front (pnpm install)…"
  (cd "$front_dir" && pnpm install)
fi

info "Aplicando migraciones…"
if ! (cd "$back_dir" && DATABASE_URL="$database_url" uv run alembic upgrade head) >"$log_dir/migrations.log" 2>&1; then
  tail -n 20 "$log_dir/migrations.log" >&2 || true
  die "las migraciones han fallado; revisa $log_dir/migrations.log."
fi

# --- 3. Emulador de Firebase Auth ------------------------------------------------

cat >"$emulator_dir/firebase.json" <<JSON
{
  "emulators": {
    "auth": { "host": "127.0.0.1", "port": $auth_port },
    "ui": { "enabled": true, "port": $ui_port }
  }
}
JSON

emulator_args=(emulators:start --only auth --project "$firebase_project")
if [[ -f "$emulator_data/firebase-export-metadata.json" ]]; then
  emulator_args+=(--import "$emulator_data")
fi
emulator_args+=(--export-on-exit "$emulator_data")

info "Arrancando el emulador de Firebase Auth…"
# Los procesos largos se lanzan con control de trabajos (set -m) solo durante el
# fork: cada uno queda en su propio grupo (se para con sus hijos con kill -- -PID),
# no hereda SIGINT ignorado y el Ctrl+C de la terminal solo llega a este script,
# que los para en orden. El resto del script se ejecuta sin control de trabajos.
set -m
(cd "$emulator_dir" && exec firebase "${emulator_args[@]}") </dev/null >"$log_dir/emulator.log" 2>&1 &
emulator_pid=$!
set +m
wait_until "El emulador de Auth" "$emulator_pid" "$log_dir/emulator.log" url_ok "$auth_url/"

# --- 4. Superadministrador -------------------------------------------------------

# localId del usuario con ese email en el emulador, o vacío.
emulator_user_id() {
  local response
  response="$(printf '{"email":["%s"]}' "$admin_email" |
    curl -fsS -X POST -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
      --data-binary @- "$identity_url/accounts:lookup")" || die "no se puede consultar el emulador de Auth."
  printf '%s' "$response" | sed -n 's/.*"localId" *: *"\([^"]*\)".*/\1/p' | head -n 1
}

# admin_in_db <uid>: el usuario existe en la BD con ese email y vinculado a ese uid.
admin_in_db() {
  local count
  count="$(printf "SELECT count(*) FROM users WHERE email = :'email' AND firebase_uid = :'uid';\n" |
    docker exec -i "$db_container" psql -U "$db_user" -d "$db_name" -tA -v ON_ERROR_STOP=1 \
      -v email="$admin_email" -v uid="$1")" ||
    die "no se puede consultar la tabla users."
  [[ "${count//[[:space:]]/}" =~ ^[1-9] ]]
}

back_env=(DATABASE_URL="$database_url" FIREBASE_AUTH_EMULATOR_HOST="$auth_host" GOOGLE_CLOUD_PROJECT="$firebase_project")

admin_created=0
# Solo se crea si falta en el emulador o en la BD (o no están vinculados entre sí:
# entonces create-superadmin falla con un mensaje claro y se sugiere --reset).
emulator_uid="$(emulator_user_id)"
if [[ -n "$emulator_uid" ]] && admin_in_db "$emulator_uid"; then
  info "El superadministrador $admin_email ya existe."
else
  info "Creando el superadministrador $admin_email…"
  if ! (cd "$back_dir" && export "${back_env[@]}" &&
    uv run turnix-back create-superadmin --email "$admin_email" --name "$admin_name") 2>&1 |
    tee "$log_dir/superadmin.log"; then
    die "create-superadmin ha fallado; revisa $log_dir/superadmin.log (si la BD y el emulador no cuadran, usa --reset)."
  fi
  admin_created=1
fi

if [[ -n "${TURNIX_LOCAL_ADMIN_PASSWORD:-}" ]]; then
  uid="$(emulator_user_id)"
  [[ -n "$uid" ]] || die "no se encuentra $admin_email en el emulador para fijar su contraseña."
  password="${TURNIX_LOCAL_ADMIN_PASSWORD//\\/\\\\}"
  password="${password//\"/\\\"}"
  # El cuerpo va por stdin (printf es interno): la contraseña no aparece en la línea de órdenes.
  printf '{"localId":"%s","password":"%s"}' "$uid" "$password" |
    curl -fsS -o /dev/null -X POST -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
      --data-binary @- "$identity_url/accounts:update" ||
    die "no se ha podido fijar la contraseña del superadministrador en el emulador."
  unset password
  info "Contraseña del superadministrador fijada desde TURNIX_LOCAL_ADMIN_PASSWORD."
fi

# --- 5. Back ---------------------------------------------------------------------

info "Arrancando el back…"
set -m
(cd "$back_dir" && export "${back_env[@]}" &&
  exec uv run fastapi dev src/turnix_back/main.py --port "$back_port") </dev/null >"$log_dir/back.log" 2>&1 &
back_pid=$!
set +m
wait_until "El back" "$back_pid" "$log_dir/back.log" url_ok "$back_url/health"

# --- 6. Front --------------------------------------------------------------------

info "Arrancando el front…"
set -m
(cd "$front_dir" && export VITE_FIREBASE_AUTH_EMULATOR_URL="$auth_url" &&
  exec pnpm dev --port "$front_port" --strictPort) </dev/null >"$log_dir/front.log" 2>&1 &
front_pid=$!
set +m
wait_until "El front" "$front_pid" "$log_dir/front.log" url_ok "$front_url/"

# --- En marcha -------------------------------------------------------------------

printf '\nTurnix local en marcha\n'
printf '  Front:                  %s\n' "$front_url"
printf '  Back:                   %s  (salud: %s/health)\n' "$back_url" "$back_url"
printf '  Interfaz del emulador:  %s\n' "$ui_url"
printf '  Base de datos:          %s  (contenedor %s)\n' "$database_url" "$db_container"
printf '  Usuario:                %s\n' "$admin_email"
if ((admin_created)) && [[ -z "${TURNIX_LOCAL_ADMIN_PASSWORD:-}" ]]; then
  printf '                          fija su contraseña con el enlace de arriba.\n'
fi
printf '  Registros:              %s\n' "$log_dir"
printf 'Pulsa Ctrl+C para pararlo todo.\n\n'

while :; do
  for name in back front emulator; do
    pid_var="${name}_pid"
    if ! kill -0 "${!pid_var}" 2>/dev/null; then
      die "el proceso \"$name\" ha terminado; revisa $log_dir/$name.log."
    fi
  done
  sleep "$poll"
done
