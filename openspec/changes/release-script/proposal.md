# Proposal

> Origen: issue [#12](https://github.com/iduetxe/Turnix/issues/12) de `iduetxe/Turnix` — «Script y skill para crear releases (GitFlow con PR a main y a develop)». Rama `feature/12-release-script`.

## Why

La release `0.1.0` se preparó a mano: sus commits de versión y `CHANGELOG.md` llegaron a `main` pero nunca volvieron a `develop`, y no se creó el tag `v0.1.0` que exige `AGENTS.md` (GitFlow). Hace falta un procedimiento único y automatizado para que cada release deje `main` y `develop` sincronizadas y etiquetadas, ahora que el despliegue continuo del front depende del merge en `main`.

No cubre funcionalidad del PRD; es tooling del flujo de trabajo (`AGENTS.md` §5, GitFlow).

## What Changes

- **arch/**: `arch/scripts/create-release.sh`:
  - `create-release.sh <X.Y.Z> <nº-issue> <fichero-changelog>`: crea `release/<X.Y.Z>` desde `develop`, integra `main`, actualiza versiones (`front/package.json`, `back/pyproject.toml` + `uv.lock`) y `CHANGELOG.md`, hace push y abre dos PRs: contra `main` y contra `develop`.
  - `create-release.sh tag <X.Y.Z>`: tras el merge en `main`, crea el tag `vX.Y.Z` y la GitHub Release con la sección del CHANGELOG.
  - Tests con repos Git temporales (remoto `bare` local) y `gh`/`uv` falsos; `shellcheck`.
- **Raíz**: skill `.claude/skills/create-release/` (propone versión y CHANGELOG, pide confirmación, ejecuta el script y, tras el merge, la fase de tag); notas en `CLAUDE.md` y en la sección GitFlow de `AGENTS.md`: las releases se crean siempre con esta skill y este script.
- Ya hecho fuera del cambio (con aprobación del humano): tag y GitHub Release `v0.1.0`.

## Capabilities

### New Capabilities
- `release-management`: creación de releases GitFlow — rama `release/*`, versionado, CHANGELOG, PRs a `main` y `develop`, y tag con GitHub Release tras el merge.

### Modified Capabilities
- Ninguna.

## Impact

- **Carpetas**: `arch/` (script, tests, README, AGENTS.md) y raíz (`.claude/skills/create-release/`, `CLAUDE.md`, `AGENTS.md`). No toca `back/`, `front/`, `solver/` ni `docs/contracts/`.
- **Contratos**: ninguno.
- **Dependencias**: ninguna nueva (bash, git, `gh` ya usados; `uv` ya requerido por el back).
- **Fuera de alcance**: hotfixes (`hotfix/*`), despliegue del back en la release, merge automático de las PRs (lo hace el humano).
