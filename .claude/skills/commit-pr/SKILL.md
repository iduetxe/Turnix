---
name: commit-pr
description: Use when making a git commit or opening a pull request in the Turnix repository. Enforces the commit message format "#<issue> :: <explicación>", GitFlow branch rules (never commit to main or develop), PR creation against the right base branch with "Closes #<issue>", and moving the GitHub Project task to "Review".
---

# Commits y Pull Requests en Turnix

Esta skill define **la única forma** de hacer commits y abrir PRs en este repositorio. Complementa la sección *Git: GitFlow obligatorio* del `AGENTS.md` raíz.

## Formato del mensaje de commit

```
#<ID-issue> :: <explicación del commit>
```

Ejemplo: `#2 :: Creación inicial del harness y el esqueleto`

Reglas:

- Empieza **siempre** por `#` + número de la issue del GitHub Project, un espacio, `::`, un espacio y la explicación. Debe cumplir la expresión regular `^#[0-9]+ :: \S.*$`.
- Explicación en **español**, breve y descriptiva de lo que aporta el commit; primera línea de 72 caracteres como máximo y sin punto final.
- Si hace falta más detalle, se deja una línea en blanco y se añade un cuerpo con viñetas (qué y por qué, no cómo).
- Un commit = un cambio coherente. Si el diff mezcla cosas independientes, se divide en varios commits.

## Hooks de Git

El repositorio tiene hooks en `.githooks/` que validan esto automáticamente (`pre-commit`: nada de commits en `main`/`develop`; `commit-msg`: formato y longitud). Antes del primer commit, comprobar que están activos:

```bash
git config --get core.hooksPath     # debe ser .githooks
git config --get core.commentChar   # debe ser ;
```

Si no lo están, activarlos con `git config core.hooksPath .githooks` y `git config core.commentChar ";"`. Si un hook rechaza el commit, se corrige el problema; nunca se usa `--no-verify`.

## Obtener el ID de la issue

1. Sacarlo del nombre de la rama: `feature/<ID>-<slug>`, `hotfix/...` o `release/...`.
   ```bash
   git branch --show-current
   ```
2. Si la rama no contiene el número (release/hotfix) o no está claro, **preguntar al humano**. Nunca inventar un número.
3. Comprobar que la issue existe y está en el proyecto:
   ```bash
   gh issue view <ID> --repo iduetxe/Turnix --json number,title,state,projectItems
   ```

## Hacer un commit

1. **Comprobar la rama.** Si es `main` o `develop`, **parar**: no se commitea ahí (GitFlow). Crear o cambiar a la rama `feature/<ID>-<slug>` desde `develop` según el `AGENTS.md`, o preguntar al humano.
2. **Revisar qué se va a commitear:**
   ```bash
   git status
   git diff
   git diff --staged
   ```
3. **Añadir ficheros por ruta**, no con `git add -A` a ciegas. No añadir nunca: `.env*` (salvo `.env.test` sin secretos), credenciales, `*.tfstate`, `tfplan`, `.terraform/`, `node_modules/`, `.venv/`, `__pycache__/`, ficheros de build.
4. **Comprobar el alcance:** si se trabaja como agente de una carpeta, el commit solo puede contener ficheros de esa carpeta (más su `tasks.md` de OpenSpec).
5. **Commit** con el formato, usando heredoc para respetar los saltos de línea:
   ```bash
   git commit -m "$(cat <<'EOF'
   #<ID> :: <explicación>

   - <detalle opcional>
   EOF
   )"
   ```
6. Verificar con `git log -1 --format=%B` que el mensaje empieza por `#<ID> :: `.

No usar `--no-verify`, `--amend` sobre commits ya publicados ni reescribir historia.

## Abrir una Pull Request

Solo cuando la implementación de la tarea está terminada.

1. **Verificación completa** de cada carpeta afectada (comandos en su `AGENTS.md`): lint, tipos, tests unitarios y, en `back/`, tests de integración con `db-test` en Docker. Además `openspec validate <id-del-cambio>` si hay cambio de OpenSpec. Si algo falla, no se abre la PR.
2. **Pedir permiso al humano para hacer push** (regla del `AGENTS.md`). Sin permiso explícito, parar aquí e informar de que está listo.
3. **Push de la rama de trabajo** (nunca de `main` ni `develop`, nunca `--force`):
   ```bash
   git push -u origin "$(git branch --show-current)"
   ```
4. **Rama base según GitFlow:**
   - `feature/*` → `develop`
   - `release/*` y `hotfix/*` → `main` (y después el humano integra también en `develop`)
5. **Crear la PR.** Título con el mismo formato que los commits:
   ```bash
   gh pr create --repo iduetxe/Turnix --base develop \
     --title "#<ID> :: <resumen de la tarea>" \
     --body "$(cat <<'EOF'
   ## Resumen
   <qué resuelve esta PR, 1–3 frases>

   ## Cambios
   - **docs/**: ...
   - **back/**: ...
   - **solver/**: ...
   - **front/**: ...
   - **arch/**: ...
   (quitar las carpetas no afectadas)

   ## OpenSpec
   Cambio: `openspec/changes/<id-del-cambio>/`

   ## Verificación
   - [x] `<comando>` → <resultado>
   - [x] ...

   ## Notas para la revisión
   <decisiones, dudas o riesgos; "Ninguna" si no hay>

   Closes #<ID>
   EOF
   )"
   ```
6. **Mover la tarea a `Review`** en el GitHub Project:
   ```bash
   ITEM_ID=$(gh project item-list 1 --owner iduetxe --limit 200 --format json \
     -q ".items[] | select(.content.number == <ID>) | .id")
   gh project item-edit --project-id PVT_kwHOAAoBUs4BxgQR \
     --id "$ITEM_ID" \
     --field-id PVTSSF_lAHOAAoBUs4BxgQRzhvYCVA \
     --single-select-option-id 7be7d224
   ```
   Si `ITEM_ID` sale vacío, la issue no está en el proyecto: informar al humano.
7. **Informar** al humano con la URL de la PR.

## Prohibido

- Hacer merge de la PR, cerrar la issue o mover la tarea a `Done`: eso lo hace el humano.
- Commitear en `main` o `develop`, hacer `push --force` o borrar ramas remotas.
- Commits o PRs sin número de issue, o con un número inventado.
