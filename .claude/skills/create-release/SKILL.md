---
name: create-release
description: Use when the human asks to create, prepare, cut or publish a release (new version, "sacar release", "nueva versión", "release X.Y.Z") in the Turnix repository, or to tag a release after its PR was merged into main. Proposes the semver version and CHANGELOG section from the PRs merged since the last tag, runs arch/scripts/create-release.sh to create release/X.Y.Z with PRs against main and develop, and after the human merges into main runs the tag phase (tag vX.Y.Z + GitHub Release).
---

# Crear una release en Turnix

Esta skill es **la única forma** de crear releases en este repositorio. Ejecuta [`arch/scripts/create-release.sh`](../../../arch/scripts/create-release.sh) y complementa la sección *Git: GitFlow obligatorio* del `AGENTS.md` raíz. Origen: issue #12, cambio de OpenSpec `release-script`.

Una release GitFlow sale de `develop`, se integra en `main` (con el tag `vX.Y.Z`) **y** vuelve a `develop`. El script abre las dos PRs a la vez para que ninguna rama se quede atrás.

## Fase 1 — Preparar la release

1. **Comprobaciones previas**
   - Árbol limpio (`git status`), `gh auth status` correcto y `uv` en el `PATH`.
   - No quedan PRs abiertas de una release anterior:
     ```bash
     gh pr list --repo iduetxe/Turnix --state open --search "head:release/"
     ```
     Si las hay, se informa al humano y se para.
   - No hay PRs de features que el humano quiera incluir sin mergear en `develop` (preguntar si hay dudas).

2. **Issue de la release.** Los commits y PRs llevan `#<nº> :: …`. Se usa la issue que el humano indique para esta release; si no la indica, **preguntar** (nunca inventar un número). Si hace falta crear una issue nueva, pedir permiso antes.

3. **Qué entra en la release.**
   ```bash
   git fetch origin --tags
   LAST=$(git tag -l 'v*' --sort=-v:refname | head -1)       # p. ej. v0.1.0
   git log --oneline "$LAST"..origin/develop --first-parent   # merges de PRs desde la última release
   gh pr list --repo iduetxe/Turnix --state merged --base develop --limit 50 \
     --json number,title,mergedAt -q '.[] | "#\(.number) \(.title) (\(.mergedAt))"'
   ```
   Quedarse con las PRs mergeadas después de la fecha del último tag.

4. **Proponer versión y CHANGELOG** (semver mientras sea `0.y.z`: funcionalidad nueva → sube `y`; solo correcciones → sube `z`). Redactar la sección en español, formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/), sin la cabecera `## [X.Y.Z]` (la añade el script) y agrupada en `### Añadido`, `### Cambiado`, `### Corregido`, `### Eliminado`. Cada viñeta enlaza la issue (`(#6)`) y, si aplica, el cambio de OpenSpec. Mismo estilo que la sección `0.1.0` de `CHANGELOG.md`.
   Escribirla en un fichero temporal **fuera del repo** (p. ej. `"$(mktemp -d)/notes-X.Y.Z.md"`).

5. **Confirmación del humano** (`AskUserQuestion`): versión, issue, contenido del CHANGELOG y aviso de que se hará push de `release/X.Y.Z` y se abrirán dos PRs. Sin confirmación explícita, parar.

6. **Ejecutar el script** desde la raíz del repo:
   ```bash
   bash arch/scripts/create-release.sh <X.Y.Z> <nº-issue> <fichero-changelog>
   ```
   Hace: rama `release/<X.Y.Z>` desde `origin/develop` → integra `origin/main` → versiones de `front/package.json` y `back/pyproject.toml` (+ `uv lock`) → sección en `CHANGELOG.md` → push → PR contra `main` (`#<nº> :: Release X.Y.Z`) y contra `develop` (`#<nº> :: Release X.Y.Z en develop`).
   Si falla (versión no mayor que el último tag, rama o tag existentes, árbol sucio, conflicto al integrar `main`, herramienta ausente), **no deja efectos**: se informa del mensaje al humano y no se intenta arreglar a mano saltándose el script.

7. **Informar** al humano con las URLs de las dos PRs y el orden de merge:
   1. Mergear la PR contra **`main`** con «Create a merge commit» (no squash). Esto dispara `deploy-front` y publica el front en `dev`.
   2. Mergear la PR contra **`develop`** (también con merge commit).
   3. Volver a invocar esta skill para la fase 2 (tag).

## Fase 2 — Tag y GitHub Release (tras el merge en `main`)

1. Comprobar que la PR contra `main` está mergeada (`gh pr list --head release/<X.Y.Z> --base main --state merged`).
2. Pedir confirmación al humano para crear el tag.
3. Ejecutar:
   ```bash
   bash arch/scripts/create-release.sh tag <X.Y.Z>
   ```
   Crea el tag `vX.Y.Z` sobre la cabeza de `origin/main` y la GitHub Release con la sección del CHANGELOG.
4. Comprobar y avisar:
   - Si la PR contra `develop` sigue abierta, recordar al humano que la mergee.
   - Estado del despliegue del front: `gh run list --repo iduetxe/Turnix --workflow deploy-front.yml --limit 1`.
   - Estado del despliegue del back (se despliega con la release, versión `X.Y.Z-<sha7>`): `gh run list --repo iduetxe/Turnix --workflow deploy-back.yml --limit 1`. Si falla, ver el diagnóstico en `docs/guides/deploy-dev.md` §11.6.
5. Informar con la URL de la GitHub Release.

## Prohibido

- Crear la rama `release/*`, sus commits o sus PRs a mano en lugar de con el script.
- Hacer merge de las PRs, `push --force`, borrar ramas remotas o reescribir historia.
- Crear el tag antes de que la PR contra `main` esté mergeada.
- Usar `--no-verify` o desactivar los hooks.
