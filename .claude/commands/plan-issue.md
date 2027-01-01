---
description: Planifica una issue del GitHub Project como un cambio de OpenSpec en su rama feature. No escribe código.
argument-hint: <nº-issue>
---

# Planificar issue

Issue: `$ARGUMENTS`. Actúas como orquestador de la raíz (`AGENTS.md` §4.1). **Solo planificas: no escribes código.**

1. **Leer la issue**: `gh issue view <nº> --repo iduetxe/Turnix --comments`. Si no hay número, lista las tareas en *Todo* del proyecto y pregunta cuál.
2. **Rama y estado**:
   - Árbol limpio; `git switch develop && git pull --ff-only` y `git switch -c feature/<nº>-<slug>` (slug corto en inglés, kebab-case).
   - Mover la tarea a **In Progress** (comandos en `AGENTS.md` §3.1).
3. **Entender**: lee `AGENTS.md`, `docs/PRD.md`, `docs/architecture.md`, los contratos de `docs/contracts/` y las specs relacionadas (`openspec list --specs`). Identifica qué carpetas toca.
4. **Resolver dudas antes de escribir nada**: lo que cambie el alcance o el comportamiento se pregunta con `AskUserQuestion`; lo menor se asume y se anota en la propuesta.
5. **Crear el cambio** con la skill `openspec-propose` (id = `<slug>`), siguiendo `openspec/config.yaml`:
   - `proposal.md` enlaza `#<nº>`.
   - Un `#### Scenario:` por criterio de aceptación y por caso de error.
   - `tasks.md` agrupado por carpeta (contratos primero), con ciclo TDD por unidad de comportamiento: *test → RED → implementar → GREEN*, indicando el comando de test.
   - `openspec validate <slug> --strict` en verde.
6. **Revisión adversarial** (siempre, antes de pedir la aprobación) con la skill `plan-reviewer`:
   - Lanza un agente nuevo que revise el cambio buscando incongruencias, casos límite y definiciones incompletas o parciales.
   - Enseña al humano su tabla completa de hallazgos (Obligatorias, Seguridad y Recomendaciones, por prioridad).
   - Corrige lo inequívoco, pregunta lo que cambie el alcance o el comportamiento y vuelve a pasar `openspec validate <slug> --strict`.
7. **Aprobación**: resume el cambio y el resultado de la revisión, y pide aprobación con `AskUserQuestion`. Si hay cambios, aplícalos y vuelve a preguntar.
8. **Commit** con la skill `commit-pr`: solo `openspec/changes/<slug>/`, mensaje `#<nº> :: Planificación de <resumen>`. Sin push ni PR.
9. **Cierre**: indica rama, ruta del cambio y siguiente paso: `/implement-issue <nº>`.
