# Design

## Context

- GitFlow en `AGENTS.md` §5: `release/<X.Y.Z>` sale de `develop` y se integra en `main` (con tag `vX.Y.Z`) y en `develop`. La `0.1.0` (PR #9) solo se mergeó en `main`: `develop` no tiene `CHANGELOG.md` ni la versión `0.1.0` de `front/package.json`.
- Hooks activos: `pre-commit` (rama y contrato OpenAPI si se toca `back/`) y `commit-msg` (`#<nº> :: …`, admite `Merge …`).
- `deploy-front.yml` publica el front en cada push a `main`.
- Motivación en `proposal.md`; comportamiento en `specs/release-management/spec.md`.

## Goals / Non-Goals

**Goals:** un solo comando para preparar la release y otro para etiquetarla; fallar pronto y sin efectos; tests sin red ni GitHub real.

**Non-Goals:** hotfixes, merge automático, despliegue del back, generación automática del texto del CHANGELOG dentro del script (lo redacta la skill, que tiene el contexto de las PRs).

## Decisions

### D1. Integrar `main` en la rama de release
`git merge --no-ff origin/main -m "Merge main en release/<X.Y.Z>"` justo después de crear la rama desde `origin/develop`. Así la PR contra `main` no tiene conflictos y la PR contra `develop` devuelve a `develop` lo que solo estaba en `main` (p. ej. el CHANGELOG de la 0.1.0). Si hay conflicto: `git merge --abort`, volver a la rama inicial, borrar la rama local y salir con error (spec). El mensaje `Merge …` lo admite `commit-msg`.
*Alternativa:* PR de `main` → `develop` aparte. Descartada: un paso más que se olvida, que es justo el problema.

### D2. Interfaz del script
`arch/scripts/create-release.sh <X.Y.Z> <nº-issue> <fichero-changelog>` y `arch/scripts/create-release.sh tag <X.Y.Z>`. `bash` con `set -euo pipefail`, mensajes en español, se ejecuta desde cualquier directorio del repo (usa `git rev-parse --show-toplevel`). El repositorio de GitHub se deduce de `gh repo view --json nameWithOwner` para construir el enlace del CHANGELOG.
- Versiones: `front/package.json` (primer `"version": "…"`) y `back/pyproject.toml` (`version = "…"` de `[project]`) con `sed` acotado; después `uv lock` en `back/` para actualizar `uv.lock`. Commit `#<nº> :: Versión X.Y.Z`.
- CHANGELOG: inserta `## [X.Y.Z] - $(date +%F)` + contenido del fichero antes del primer `## [` y la línea de enlace antes del primer enlace `[x.y.z]:` existente (o al final). Commit `#<nº> :: CHANGELOG de la versión X.Y.Z`. Si `CHANGELOG.md` no existiera tras integrar `main`, se crea con la cabecera actual.
- `git push -u origin release/<X.Y.Z>` (nunca `--force`) y dos `gh pr create` (base `main` y `develop`) con el cuerpo: sección del CHANGELOG + `Refs #<nº>` + orden de merge recomendado.
- `tag`: `gh pr list --head release/<X.Y.Z> --base main --state merged`; extrae la sección de `git show origin/main:CHANGELOG.md`; `gh release create vX.Y.Z --target "$(git rev-parse origin/main)" --title vX.Y.Z --notes-file`. Se usa el SHA **completo** (GitHub rechaza el corto).
- Comparación semver con `sort -V` frente al último tag `v*` (si no hay tags, cualquier versión vale).

### D3. Tests
`arch/scripts/tests/create_release_test.sh`: crea un remoto `bare` local y un clon temporales con `develop`, `main` y ficheros mínimos (`front/package.json`, `back/pyproject.toml`, `back/uv.lock`, `CHANGELOG.md`); `gh` y `uv` falsos en un `PATH` controlado que registran llamadas (`gh repo view` devuelve un `nameWithOwner` ficticio, `gh pr list` devuelve merged/abierta según variable). `core.hooksPath` vacío en el clon de prueba (los hooks reales se prueban en `.githooks/tests/`). Cubre todos los escenarios de la spec. `shellcheck` limpio.

### D4. Skill `create-release`
`.claude/skills/create-release/SKILL.md` (raíz, la escribe el orquestador como `commit-pr`). Fase 1: comprobar que no hay PRs pendientes de la release anterior, elegir la issue de la release (preguntar si no está clara), listar las PRs mergeadas en `develop` desde el último tag, proponer versión semver y sección del CHANGELOG (Keep a Changelog, en español), pedir confirmación y ejecutar el script. Fase 2 (tras el merge del humano en `main`): pedir confirmación y ejecutar `create-release.sh tag`; recordar mergear también la PR contra `develop` y comprobar el despliegue del front. Orden de merge recomendado: primero `main`, después `develop`.

### D5. Recordatorio permanente
`CLAUDE.md` raíz añade una sección corta («Releases: siempre con la skill `create-release` y `arch/scripts/create-release.sh`; PR a `main` y a `develop`; tag tras el merge») además del `@AGENTS.md`, y la sección GitFlow de `AGENTS.md` lo enlaza en la fila de `release/*`.

## Risks / Trade-offs

- [El humano mergea solo una de las dos PRs] → la skill y el cuerpo de las PRs indican el orden y la fase 2 lo comprueba y avisa si la PR a `develop` sigue abierta.
- [Squash merge en `main` rompería la ascendencia] → el cuerpo de la PR pide «Create a merge commit»; la integración de `main` en la siguiente release (D1) absorbe la divergencia igualmente.
- [`uv lock` sin red] → `uv lock` resuelve con la caché/índice; si falla, el script aborta antes de commitear y se reintenta.
