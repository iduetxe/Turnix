# Tasks

> Orden: `arch` (1) y `back` (3) → `repo` (2). Ciclo TDD en el script: test → **RED** → implementar → **GREEN**. Sin contratos en `docs/contracts/`.

## 1. arch — Script de release (`arch/scripts/`) — spec `release-management`

- [x] 1.1 Validaciones previas (design D2): test `arch/scripts/tests/create_release_test.sh` (D3) con los escenarios de «Validaciones previas sin efectos» (uso sin argumentos, versión `0.2` inválida, versión `0.1.0`/`0.0.9` no mayor que `v0.1.0`, árbol sucio, `release/0.2.0` existente en el remoto, fichero de CHANGELOG ausente o vacío, sin `gh`, sin `uv`): en todos, código ≠ 0, mensaje esperado y sin rama/commit/push/PR → RED con `bash arch/scripts/tests/create_release_test.sh` → implementar en `arch/scripts/create-release.sh` → GREEN. — test: arch/scripts/tests/create_release_test.sh (validaciones)
- [x] 1.2 Rama, integración de `main`, versiones y CHANGELOG (D1, D2): ampliar el test (rama creada desde `origin/develop` con el commit exclusivo de `main` integrado; `front/package.json` y `back/pyproject.toml` en `0.2.0`; `uv lock` invocado en `back/`; sección `## [0.2.0] - <fecha>` antes de `## [0.1.0]` y enlace `[0.2.0]`; commits `#12 :: Versión 0.2.0` y `#12 :: CHANGELOG de la versión 0.2.0`; conflicto al integrar `main` → código ≠ 0, sin merge a medias, rama local borrada, vuelta a la rama inicial, sin push) → RED → implementar → GREEN. — test: arch/scripts/tests/create_release_test.sh (rama, merge de main, versiones, CHANGELOG, conflicto)
- [x] 1.3 Push y PRs (D2): ampliar el test (`release/0.2.0` existe en el remoto `bare`; `gh pr create` invocado dos veces con `--base main --title "#12 :: Release 0.2.0"` y `--base develop --title "#12 :: Release 0.2.0 en develop"`; ningún `--force` ni `gh pr merge`) → RED → implementar → GREEN. — test: arch/scripts/tests/create_release_test.sh (push y dos PRs)
- [x] 1.4 Subcomando `tag` (D2): ampliar el test (PR mergeada → `gh release create v0.2.0 --target <sha completo de origin/main> --title v0.2.0` con la sección `0.2.0` como notas; PR abierta → código ≠ 0 sin tag; tag existente → código ≠ 0) → RED → implementar → GREEN; `shellcheck arch/scripts/create-release.sh arch/scripts/tests/create_release_test.sh` limpio. — test: arch/scripts/tests/create_release_test.sh (tag; 174 ok) + shellcheck
- [x] 1.5 Documentación: sección «Crear una release» en `arch/README.md` (uso, fases, orden de merge, qué hace cada paso) y comandos/estructura en `arch/AGENTS.md`. Verificación: enlaces resuelven y `bash arch/scripts/create-release.sh` sin argumentos muestra el uso. — verificado: enlaces de arch/README.md §10 y arch/AGENTS.md; uso sin argumentos (exit 2)

## 2. repo — Skill y recordatorios (raíz; depende de 1)

- [x] 2.1 Crear `.claude/skills/create-release/SKILL.md` (design D4) con las fases 1 y 2, confirmaciones del humano y prohibiciones (merge, `--force`, tag antes del merge). Verificación: los comandos citados existen y coinciden con la interfaz del script. — verificado: comandos de la skill coinciden con la interfaz del script
- [x] 2.2 `CLAUDE.md` raíz (sección «Releases») y fila `release/*` de la tabla GitFlow de `AGENTS.md` enlazando la skill y el script (design D5). Verificación: `CLAUDE.md` sigue importando `@AGENTS.md` y el texto es coherente con la skill. — verificado: CLAUDE.md importa @AGENTS.md y fila release/* de AGENTS.md enlaza la skill
- [x] 2.3 Verificación integral: `bash arch/scripts/tests/create_release_test.sh`, `shellcheck` y `openspec validate release-script --strict` en verde. — verificado: create_release_test 174 ok, deploy_back_test 30 ok, shellcheck, openspec validate --strict

## 3. back — Tests independientes de la versión del paquete (descubierto al implementar)

- [x] 3.1 `back/tests/unit/test_config.py` y `back/tests/unit/api/v1/test_ping.py` fijan la versión literal `"0.1.0"`; al subir `back/pyproject.toml` en una release el CI del back fallaría. Cambiarlos para que esperen `importlib.metadata.version("turnix-back")`. RED: subir temporalmente la versión en `pyproject.toml` (`uv lock`) y ver fallar los tests actuales → corregir los tests → GREEN con la versión subida y con la original restaurada; `uv run ruff check . && uv run ruff format --check . && uv run mypy src && uv run pytest` en verde. — test: back/tests/unit/test_config.py + back/tests/unit/api/v1/test_ping.py (verde con 0.2.0 y con 0.1.0)

## Workflow follow-up

- Tras el merge de esta PR y de la PR #11 en `develop`: crear la release `0.2.0` con la skill `create-release` y, tras el merge en `main`, la fase de tag.
- Tras el merge: `openspec archive release-script`.
