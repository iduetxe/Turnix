#!/bin/sh
# Hook PostToolUse de Claude Code (Edit|Write|MultiEdit): pasa ESLint sobre el
# fichero .ts/.tsx de front/ recién editado. Si hay errores, los escribe en
# stderr y sale con 2 para que Claude Code se los devuelva al agente como
# bloqueo. Cualquier otro fichero se ignora (sale con 0 sin salida).

input=$(cat)

if ! command -v node >/dev/null 2>&1; then
  echo "⚠ front-lint: no hay 'node' en el PATH; no se ha pasado ESLint." >&2
  exit 0
fi

file=$(printf '%s' "$input" | node -e '
let s = "";
process.stdin.on("data", (c) => { s += c; });
process.stdin.on("end", () => {
  try {
    const p = JSON.parse(s)?.tool_input?.file_path;
    if (typeof p === "string") process.stdout.write(p);
  } catch {}
});
')
[ -n "$file" ] || exit 0

top=${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}
[ -n "$top" ] || exit 0

case "$file" in
  /*) ;;
  *) file="$top/$file" ;;
esac

case "$file" in
  */schema.gen.ts) exit 0 ;;
  "$top/front/"*.ts|"$top/front/"*.tsx) ;;
  *) exit 0 ;;
esac

if [ ! -d "$top/front/node_modules" ]; then
  echo "⚠ front-lint: faltan las dependencias del front; no se ha pasado ESLint." >&2
  echo "  Ejecuta 'pnpm install' en front/." >&2
  exit 0
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "⚠ front-lint: no hay 'pnpm' en el PATH; no se ha pasado ESLint." >&2
  exit 0
fi

if ! result=$(pnpm --dir "$top/front" exec eslint --no-warn-ignored "$file" 2>&1); then
  printf 'ESLint ha encontrado errores en %s:\n%s\n' "${file#"$top"/}" "$result" >&2
  exit 2
fi

exit 0
