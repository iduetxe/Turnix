#!/bin/sh
set -u

script_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
hook="$script_dir/../front-lint.sh"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT INT TERM

node_bin=$(command -v node) || { echo "FAIL - hace falta 'node' para ejecutar el test"; exit 1; }
node_dir=$(dirname -- "$node_bin")
fakebin="$work/fakebin"
pnpm_log="$work/pnpm.log"
mkdir -p "$fakebin"

cat >"$fakebin/pnpm" <<'EOS'
#!/bin/sh
printf '%s\n' "$*" >>"$FAKE_PNPM_LOG"
if [ "${FAKE_ESLINT_EXIT:-0}" -ne 0 ]; then
  echo "x.tsx:3:10  error  Texto literal en JSX  i18next/no-literal-string"
fi
exit "${FAKE_ESLINT_EXIT:-0}"
EOS
chmod +x "$fakebin/pnpm"

export FAKE_PNPM_LOG="$pnpm_log"
export PATH="$fakebin:$node_dir:/usr/bin:/bin"

repo="$work/repo"
mkdir -p "$repo/front/src/api" "$repo/front/node_modules" "$repo/back"

failures=0
passes=0
out="$work/out.txt"
err="$work/err.txt"

pass() { passes=$((passes + 1)); echo "ok   - $1"; }
fail() {
  failures=$((failures + 1))
  echo "FAIL - $1"
  for f in "$out" "$err"; do
    if [ -f "$f" ]; then sed "s/^/       | $(basename "$f"): /" "$f"; fi
  done
}

payload() {
  printf '{"session_id":"s","hook_event_name":"PostToolUse","tool_name":"%s","tool_input":{"file_path":"%s","content":"x"},"tool_response":{"success":true}}' "$1" "$2"
}

# run_hook <tool> <file_path> [VAR=valor...]: ejecuta el hook y deja el código en $code
run_hook() {
  tool="$1"; file="$2"; shift 2
  rm -f "$pnpm_log"
  payload "$tool" "$file" | env CLAUDE_PROJECT_DIR="$repo" "$@" sh "$hook" >"$out" 2>"$err"
  code=$?
}

pnpm_called() { [ -s "$pnpm_log" ]; }

run_hook Edit "$repo/front/src/x.tsx" FAKE_ESLINT_EXIT=1
if [ "$code" -ne 2 ]; then
  fail "(a) front/src/x.tsx con ESLint fallido sale con 2 (salió con $code)"
elif ! grep -q "i18next/no-literal-string" "$err"; then
  fail "(a) la salida de ESLint va a stderr"
else
  pass "(a) front/src/x.tsx con ESLint fallido sale con 2 y la salida de ESLint en stderr"
fi
if [ -f "$pnpm_log" ] && grep -qxF -- "--dir $repo/front exec eslint --no-warn-ignored $repo/front/src/x.tsx" "$pnpm_log"; then
  pass "(a) pnpm se invoca con '--dir <top>/front exec eslint --no-warn-ignored <fichero>'"
else
  echo "pnpm.log: $(cat "$pnpm_log" 2>/dev/null)" >"$out"; : >"$err"
  fail "(a) pnpm se invoca con los argumentos esperados"
fi

run_hook Write "$repo/front/src/x.ts"
if [ "$code" -ne 0 ]; then
  fail "(b) front/src/x.ts correcto sale con 0 (salió con $code)"
elif [ -s "$out" ] || [ -s "$err" ]; then
  fail "(b) front/src/x.ts correcto no produce salida"
elif ! pnpm_called; then
  fail "(b) front/src/x.ts correcto invoca ESLint"
else
  pass "(b) front/src/x.ts correcto sale con 0 sin salida"
fi

for case_file in "c|$repo/back/main.py" "d|$repo/front/src/api/schema.gen.ts" "e|$repo/front/README.md"; do
  id=${case_file%%|*}; f=${case_file#*|}
  run_hook Edit "$f" FAKE_ESLINT_EXIT=1
  if [ "$code" -ne 0 ]; then
    fail "($id) ${f#"$repo"/} sale con 0 (salió con $code)"
  elif pnpm_called; then
    fail "($id) ${f#"$repo"/} no invoca pnpm"
  else
    pass "($id) ${f#"$repo"/} sale con 0 sin invocar pnpm"
  fi
done

rmdir "$repo/front/node_modules"
run_hook MultiEdit "$repo/front/src/x.tsx" FAKE_ESLINT_EXIT=1
if [ "$code" -ne 0 ]; then
  fail "(f) sin front/node_modules sale con 0 (salió con $code)"
elif ! grep -q "pnpm install" "$err"; then
  fail "(f) sin front/node_modules avisa en stderr de 'pnpm install'"
elif pnpm_called; then
  fail "(f) sin front/node_modules no invoca pnpm"
else
  pass "(f) sin front/node_modules sale con 0 y avisa de 'pnpm install'"
fi
mkdir -p "$repo/front/node_modules"

# Sin CLAUDE_PROJECT_DIR, la raíz se obtiene con git desde el directorio actual.
git init -q "$repo"
rm -f "$pnpm_log"
(cd "$repo/back" && payload Edit "$repo/front/src/x.tsx" \
  | env -u CLAUDE_PROJECT_DIR FAKE_ESLINT_EXIT=1 sh "$hook" >"$out" 2>"$err")
code=$?
if [ "$code" -eq 2 ] && pnpm_called; then
  pass "(g) sin CLAUDE_PROJECT_DIR localiza la raíz con git"
else
  fail "(g) sin CLAUDE_PROJECT_DIR localiza la raíz con git (salió con $code)"
fi

echo
echo "$passes ok, $failures fallos"
[ "$failures" -eq 0 ]
