#!/bin/sh
# Tests del hook .githooks/pre-commit (design D5 del cambio back-skeleton).
#
# Crea repos temporales, instala solo el pre-commit bajo prueba con
# core.hooksPath y sustituye `uv` por un falso en un PATH controlado que
# registra si se invoca. Su resultado se controla con FAKE_UV_EXIT y
# FAKE_UV_MSG.
#
# Uso: sh .githooks/tests/pre-commit_test.sh

set -u

script_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
hook="$script_dir/../pre-commit"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT INT TERM

# Entorno controlado: sin uv real (vive en ~/.local/bin), sin config global.
base_path=/usr/bin:/bin
fakebin="$work/fakebin"
hooksdir="$work/hooks"
uv_log="$work/uv.log"
mkdir -p "$fakebin" "$hooksdir"
cp "$hook" "$hooksdir/pre-commit"
chmod +x "$hooksdir/pre-commit"

cat >"$fakebin/uv" <<'EOF'
#!/bin/sh
printf '%s | %s\n' "$(pwd)" "$*" >>"$FAKE_UV_LOG"
if [ -n "${FAKE_UV_MSG:-}" ]; then
  printf '%s\n' "$FAKE_UV_MSG" >&2
fi
case "$*" in
  *lint-imports*) exit "${FAKE_UV_LINT_EXIT:-${FAKE_UV_EXIT:-0}}" ;;
  *openapi_export*) exit "${FAKE_UV_CHECK_EXIT:-${FAKE_UV_EXIT:-0}}" ;;
esac
exit "${FAKE_UV_EXIT:-0}"
EOF
chmod +x "$fakebin/uv"

export FAKE_UV_LOG="$uv_log"
export GIT_CONFIG_NOSYSTEM=1
export HOME="$work/home"
mkdir -p "$HOME"

failures=0
passes=0
out="$work/out.txt"

pass() { passes=$((passes + 1)); echo "ok   - $1"; }
fail() {
  failures=$((failures + 1))
  echo "FAIL - $1"
  if [ -f "$out" ]; then sed 's/^/       | /' "$out"; fi
}

# new_repo <dir>: repo en rama feature con back/, front/ y docs/contracts/
# ya versionados; el hook se activa después del commit inicial.
new_repo() {
  repo="$1"
  git init -q -b feature/6-test "$repo"
  git -C "$repo" config user.name "Persona Ficticia"
  git -C "$repo" config user.email "ficticia@example.invalid"
  git -C "$repo" config core.commentChar ";"
  mkdir -p "$repo/back" "$repo/front" "$repo/docs/contracts" "$repo/docs/guides"
  echo "x = 1" >"$repo/back/app.py"
  echo "app" >"$repo/front/index.html"
  echo "openapi: 3.1.0" >"$repo/docs/contracts/openapi.yaml"
  echo "guía" >"$repo/docs/guides/guide.md"
  git -C "$repo" add -A
  git -C "$repo" commit -q -m "#6 :: inicial"
  git -C "$repo" config core.hooksPath "$hooksdir"
}

# try_commit <repo> <path>: modifica y prepara <path>, intenta el commit.
# Deja la salida en $out y devuelve el código de git commit.
try_commit() {
  echo "cambio $$" >>"$1/$2"
  git -C "$1" add -- "$2"
  rm -f "$uv_log"
  git -C "$1" commit -q -m "#6 :: prueba" >"$out" 2>&1
}

uv_called() { [ -s "$uv_log" ]; }
uv_ran() { [ -f "$uv_log" ] && grep -qF "$1" "$uv_log"; }
show_uv_log() { echo "uv.log: $(cat "$uv_log" 2>/dev/null)" >>"$out"; }

check_cmd="run --frozen python -m turnix_back.openapi_export --check"
lint_cmd="run --frozen lint-imports"

# --- (a) main y develop → rechazado ------------------------------------------
for b in main develop; do
  r="$work/a-$b"
  new_repo "$r"
  git -C "$r" switch -q -c "$b"
  if PATH="$fakebin:$base_path" try_commit "$r" front/index.html; then
    fail "(a) commit en $b rechazado"
  elif grep -q "No se puede hacer commit directamente en '$b'" "$out"; then
    pass "(a) commit en $b rechazado"
  else
    fail "(a) commit en $b rechazado con el mensaje de GitFlow"
  fi
  # También si toca back/ (y sin invocar uv: la rama se comprueba primero)
  if PATH="$fakebin:$base_path" try_commit "$r" back/app.py; then
    fail "(a) commit en $b que toca back/ rechazado"
  elif uv_called; then
    fail "(a) commit en $b que toca back/ no invoca uv"
  else
    pass "(a) commit en $b que toca back/ rechazado sin invocar uv"
  fi
done

# --- (b) solo front/ (y docs/guides/) → aceptado, uv no invocado -------------
r="$work/b"
new_repo "$r"
for p in front/index.html docs/guides/guide.md; do
  if ! PATH="$fakebin:$base_path" FAKE_UV_EXIT=1 try_commit "$r" "$p"; then
    fail "(b) commit solo en $p aceptado"
  elif uv_called; then
    fail "(b) commit solo en $p no invoca uv"
  else
    pass "(b) commit solo en $p aceptado sin invocar uv"
  fi
done

# --- (c) back/ con check fallido → rechazado con comando de regeneración ------
r="$work/c"
new_repo "$r"
if PATH="$fakebin:$base_path" FAKE_UV_EXIT=1 FAKE_UV_MSG="salida del check" \
  try_commit "$r" back/app.py; then
  fail "(c) commit en back/ con check fallido rechazado"
elif ! uv_called; then
  fail "(c) commit en back/ con check fallido invoca uv"
elif ! grep -qF "cd back && uv run python -m turnix_back.openapi_export" "$out"; then
  fail "(c) mensaje con el comando de regeneración"
else
  pass "(c) commit en back/ con check fallido rechazado con comando de regeneración"
fi
if [ -f "$uv_log" ] && grep -qF "$r/back | run --frozen python -m turnix_back.openapi_export --check" "$uv_log"; then
  pass "(c) uv se invoca desde back/ con 'run --frozen python -m turnix_back.openapi_export --check'"
else
  echo "uv.log: $(cat "$uv_log" 2>/dev/null)" >"$out"
  fail "(c) uv se invoca desde back/ con los argumentos esperados"
fi

# --- (d) back/ con check correcto → aceptado ----------------------------------
r="$work/d"
new_repo "$r"
if ! PATH="$fakebin:$base_path" FAKE_UV_EXIT=0 try_commit "$r" back/app.py; then
  fail "(d) commit en back/ con check correcto aceptado"
elif ! uv_called; then
  fail "(d) commit en back/ con check correcto invoca uv"
else
  pass "(d) commit en back/ con check correcto aceptado"
fi

# --- (e) back/ sin uv en PATH → rechazado con mensaje sobre uv ----------------
r="$work/e"
new_repo "$r"
if PATH="$base_path" command -v uv >/dev/null 2>&1; then
  echo "uv encontrado en $base_path: $(PATH="$base_path" command -v uv)" >"$out"
  fail "(e) precondición: no hay uv en $base_path"
elif PATH="$base_path" try_commit "$r" back/app.py; then
  fail "(e) commit en back/ sin uv rechazado"
elif ! grep -q "uv" "$out"; then
  fail "(e) mensaje que menciona uv"
else
  pass "(e) commit en back/ sin uv rechazado con mensaje sobre uv"
fi

# --- (f) solo docs/contracts/openapi.yaml → se ejecuta el check ---------------
r="$work/f"
new_repo "$r"
if PATH="$fakebin:$base_path" FAKE_UV_EXIT=1 try_commit "$r" docs/contracts/openapi.yaml; then
  fail "(f) commit solo en openapi.yaml con check fallido rechazado"
elif ! uv_called; then
  fail "(f) commit solo en openapi.yaml ejecuta el check"
else
  pass "(f) commit solo en openapi.yaml ejecuta el check y se rechaza si falla"
fi
if ! PATH="$fakebin:$base_path" FAKE_UV_EXIT=0 try_commit "$r" docs/contracts/openapi.yaml; then
  fail "(f) commit solo en openapi.yaml con check correcto aceptado"
elif ! uv_called; then
  fail "(f) commit solo en openapi.yaml con check correcto ejecuta el check"
else
  pass "(f) commit solo en openapi.yaml con check correcto aceptado"
fi

if [ -f "$uv_log" ] && grep -qF "lint-imports" "$uv_log"; then
  show_uv_log
  fail "(f) commit solo en openapi.yaml no ejecuta lint-imports"
else
  pass "(f) commit solo en openapi.yaml no ejecuta lint-imports"
fi

r="$work/g"
new_repo "$r"
if PATH="$fakebin:$base_path" FAKE_UV_CHECK_EXIT=1 try_commit "$r" back/app.py; then
  fail "(g) commit en back/ con contrato fallido rechazado"
elif uv_ran "lint-imports"; then
  show_uv_log
  fail "(g) commit en back/ con contrato fallido no llega a ejecutar lint-imports"
else
  pass "(g) commit en back/ con contrato fallido rechazado sin ejecutar lint-imports"
fi

r="$work/h"
new_repo "$r"
if PATH="$fakebin:$base_path" FAKE_UV_LINT_EXIT=1 FAKE_UV_MSG="salida de lint-imports" \
  try_commit "$r" back/app.py; then
  fail "(h) commit en back/ con lint-imports fallido rechazado"
elif ! grep -qF "cd back && uv run lint-imports" "$out"; then
  show_uv_log
  fail "(h) mensaje con 'cd back && uv run lint-imports'"
else
  pass "(h) commit en back/ con lint-imports fallido rechazado con 'cd back && uv run lint-imports'"
fi
if uv_ran "$r/back | $lint_cmd"; then
  pass "(h) lint-imports se invoca desde back/ con '$lint_cmd'"
else
  : >"$out"; show_uv_log
  fail "(h) lint-imports se invoca desde back/ con '$lint_cmd'"
fi

r="$work/i"
new_repo "$r"
if ! PATH="$fakebin:$base_path" FAKE_UV_EXIT=0 try_commit "$r" back/app.py; then
  fail "(i) commit en back/ con contrato y arquitectura correctos aceptado"
elif ! uv_ran "$r/back | $check_cmd" || ! uv_ran "$r/back | $lint_cmd"; then
  show_uv_log
  fail "(i) commit en back/ correcto ejecuta contrato y lint-imports"
elif [ "$(grep -n "$check_cmd" "$uv_log" | cut -d: -f1)" -gt \
  "$(grep -n "$lint_cmd" "$uv_log" | cut -d: -f1)" ]; then
  show_uv_log
  fail "(i) el contrato se comprueba antes que lint-imports"
else
  pass "(i) commit en back/ correcto aceptado tras contrato y lint-imports (en ese orden)"
fi

r="$work/j"
new_repo "$r"
if ! PATH="$fakebin:$base_path" FAKE_UV_LINT_EXIT=1 try_commit "$r" front/index.html; then
  fail "(j) commit solo en front/ con lint-imports fallido aceptado"
elif uv_called; then
  show_uv_log
  fail "(j) commit solo en front/ no invoca uv"
else
  pass "(j) commit solo en front/ aceptado sin invocar uv"
fi

echo
echo "$passes ok, $failures fallos"
[ "$failures" -eq 0 ]
