# Spec Delta

## Purpose

Crear releases de Turnix siguiendo GitFlow de forma reproducible, de modo que cada versión quede en `main` con su tag y vuelva a `develop` con el mismo versionado y CHANGELOG.

## ADDED Requirements

### Requirement: Rama de release desde develop con main integrado
El procedimiento de release SHALL crear `release/<X.Y.Z>` desde `origin/develop` actualizado e integrar `origin/main` en ella, de modo que la rama contenga todo lo publicado previamente.

#### Scenario: Release con commits de main ausentes en develop
- **GIVEN** `origin/main` tiene un commit `CHANGELOG de la versión 0.1.0` que no está en `origin/develop`
- **WHEN** se ejecuta `create-release.sh 0.2.0 12 notas.md`
- **THEN** existe `release/0.2.0` y contiene tanto la cabeza de `origin/develop` como ese commit de `origin/main`

#### Scenario: Conflicto al integrar main
- **GIVEN** `origin/main` y `origin/develop` modifican la misma línea de un fichero de forma distinta
- **WHEN** se ejecuta `create-release.sh 0.2.0 12 notas.md`
- **THEN** termina con código distinto de 0, el mensaje indica el conflicto, no queda merge a medias, la rama local `release/0.2.0` no existe, se vuelve a la rama inicial y no se hace push ni se crean PRs

### Requirement: Versionado y CHANGELOG de la release
La rama de release SHALL contener la versión `X.Y.Z` en `front/package.json` y en `back/pyproject.toml` (con `back/uv.lock` coherente) y una sección `## [X.Y.Z] - <fecha>` al principio de las versiones de `CHANGELOG.md` con el contenido proporcionado y el enlace `[X.Y.Z]` a la GitHub Release, en commits con el formato `#<nº-issue> :: …`.

#### Scenario: Versiones y CHANGELOG actualizados
- **GIVEN** `front/package.json` y `back/pyproject.toml` en `0.1.0`, `CHANGELOG.md` con la sección `0.1.0` y un fichero `notas.md` con `### Añadido` y una viñeta
- **WHEN** se ejecuta `create-release.sh 0.2.0 12 notas.md` el 2026-12-30
- **THEN** ambos ficheros declaran `0.2.0`, `CHANGELOG.md` tiene `## [0.2.0] - 2026-12-30` con el contenido de `notas.md` antes de `## [0.1.0]` y la línea `[0.2.0]: https://github.com/iduetxe/Turnix/releases/tag/v0.2.0`
- **AND** los commits nuevos de la rama empiezan por `#12 :: ` (salvo el merge de `main`)

### Requirement: PRs de la release a main y a develop
Tras preparar la rama, el procedimiento SHALL hacer push de `release/<X.Y.Z>` (sin `--force`) y abrir una PR contra `main` titulada `#<nº> :: Release X.Y.Z` y otra contra `develop` titulada `#<nº> :: Release X.Y.Z en develop`, ambas con la sección del CHANGELOG y la referencia a la issue. Nunca hace merge.

#### Scenario: Dos PRs abiertas
- **WHEN** `create-release.sh 0.2.0 12 notas.md` termina con éxito
- **THEN** `release/0.2.0` existe en `origin` y se han creado dos PRs desde ella, con bases `main` y `develop` y los títulos indicados, y el script muestra sus URLs

### Requirement: Validaciones previas sin efectos
El procedimiento SHALL comprobar antes de modificar nada que la versión es semver `X.Y.Z` mayor que el último tag `v*`, que no existen ni el tag `vX.Y.Z` ni la rama `release/X.Y.Z` (local o remota), que el árbol de trabajo está limpio, que el fichero de CHANGELOG existe y no está vacío, y que `git`, `gh` y `uv` están disponibles; si alguna falla, SHALL terminar con código distinto de 0 sin crear ramas, commits, pushes ni PRs.

#### Scenario: Versión inválida
- **WHEN** se ejecuta `create-release.sh 0.2 12 notas.md`
- **THEN** termina con código distinto de 0 y un mensaje sobre el formato `X.Y.Z`, sin crear la rama

#### Scenario: Versión no mayor que la última
- **GIVEN** existe el tag `v0.1.0`
- **WHEN** se ejecuta `create-release.sh 0.1.0 12 notas.md` o `create-release.sh 0.0.9 12 notas.md`
- **THEN** termina con código distinto de 0 indicando que la versión debe ser mayor que `0.1.0`

#### Scenario: Árbol sucio
- **GIVEN** un fichero modificado sin commitear
- **WHEN** se ejecuta el script
- **THEN** termina con código distinto de 0 indicando que el árbol de trabajo debe estar limpio

#### Scenario: Rama de release ya existente
- **GIVEN** `release/0.2.0` existe en `origin`
- **WHEN** se ejecuta `create-release.sh 0.2.0 12 notas.md`
- **THEN** termina con código distinto de 0 indicando que la rama ya existe

#### Scenario: Herramienta ausente
- **GIVEN** un `PATH` sin `gh` (o sin `uv`)
- **WHEN** se ejecuta el script con argumentos válidos
- **THEN** termina con código distinto de 0 y el mensaje nombra la herramienta que falta

### Requirement: Tag y GitHub Release tras el merge en main
`create-release.sh tag <X.Y.Z>` SHALL comprobar que la PR de `release/<X.Y.Z>` contra `main` está mergeada y que el tag no existe, y entonces crear el tag `vX.Y.Z` sobre la cabeza de `origin/main` y la GitHub Release `vX.Y.Z` con la sección `X.Y.Z` del CHANGELOG de `main` como notas.

#### Scenario: Tag tras el merge
- **GIVEN** la PR `release/0.2.0` → `main` está mergeada y `origin/main` contiene la sección `0.2.0` del CHANGELOG
- **WHEN** se ejecuta `create-release.sh tag 0.2.0`
- **THEN** se ejecuta `gh release create v0.2.0 --target <sha completo de origin/main> --title v0.2.0` con la sección `0.2.0` como notas

#### Scenario: PR aún no mergeada
- **GIVEN** la PR `release/0.2.0` → `main` sigue abierta
- **WHEN** se ejecuta `create-release.sh tag 0.2.0`
- **THEN** termina con código distinto de 0 indicando que primero hay que mergear la PR en `main`, sin crear el tag

#### Scenario: Tag ya existente
- **GIVEN** existe el tag `v0.2.0`
- **WHEN** se ejecuta `create-release.sh tag 0.2.0`
- **THEN** termina con código distinto de 0 sin crear nada

### Requirement: Releases solo mediante la skill
Los agentes SHALL crear releases únicamente con la skill `create-release`, que ejecuta `arch/scripts/create-release.sh`, pide confirmación al humano antes de crear la rama y las PRs y antes de crear el tag, y nunca hace merge.

#### Scenario: Petición de release
- **WHEN** el humano pide crear una release
- **THEN** el agente usa la skill `create-release`, propone la versión y la sección del CHANGELOG a partir de las PRs mergeadas en `develop` desde el último tag y, tras la confirmación, ejecuta el script
