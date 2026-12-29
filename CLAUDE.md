@AGENTS.md

## Releases (no olvidar)

- Las releases se crean **siempre** con la skill [`create-release`](.claude/skills/create-release/SKILL.md), que ejecuta [`arch/scripts/create-release.sh`](arch/scripts/create-release.sh). Nunca a mano.
- El script crea `release/<X.Y.Z>` desde `develop`, integra `main`, sube versiones y `CHANGELOG.md` y abre **dos PRs: contra `main` y contra `develop`**, para que ambas ramas queden actualizadas.
- Tras el merge en `main` (primero `main`, después `develop`, siempre con merge commit), la misma skill crea el tag `vX.Y.Z` y la GitHub Release con `create-release.sh tag <X.Y.Z>`.
