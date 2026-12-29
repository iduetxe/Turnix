---
description: Implementa el cambio de OpenSpec de una issue con un agente por carpeta y TDD, abre la PR contra develop y deja la tarea en Review.
argument-hint: <nº-issue>
---

# Implementar issue

Issue: `$ARGUMENTS`. Actúas como orquestador de la raíz (`AGENTS.md` §4.1): **no escribes código**, lanzas un agente por carpeta, verificas y entregas.

1. **Preparar**:
   - Estar en `feature/<nº>-<slug>` (nunca `main`/`develop`) e integrar `develop` con `git merge origin/develop`.
   - Leer el cambio `openspec/changes/<slug>/` (proposal, specs, design, tasks) generado por `/plan-issue`.
2. **Implementar** siguiendo la skill `openspec-apply-change`, pero delegando cada grupo de carpeta de `tasks.md` a un agente nuevo (`Agent`). Contratos (`docs`) primero; los grupos independientes, en paralelo. El prompt de cada agente incluye:
   - repo, carpeta, rama, ruta del cambio y sus tareas exactas;
   - leer `AGENTS.md` raíz y el de su carpeta;
   - **TDD**: escribir el test → confirmar ROJO → implementar lo mínimo → confirmar VERDE;
   - solo tocar su carpeta; no commitear ni marcar `tasks.md`; si algo no encaja, parar y reportar;
   - informe final: tarea → test que la verifica, ficheros cambiados, comandos ejecutados y resultado.
3. **Verificar cada grupo**:
   - Solo ha cambiado su carpeta.
   - Cada tarea tiene su test (unitario; en `back` también de integración si aplica).
   - Lint, tipos y tests de la carpeta en verde.
   - Si falla, devolverlo al agente con `SendMessage`.
   - Al final, marcar en `tasks.md` las tareas hechas con la ruta de su test.
4. **Verificación final**: tests de todas las carpetas afectadas y `openspec validate <slug> --strict`.
5. **Commits, push y PR** con la skill `commit-pr`:
   - Un commit por carpeta con `#<nº> :: <explicación>`.
   - Confirmar con el humano antes de commitear y antes del push.
   - PR contra `develop` con `Closes #<nº>` y tarea a **Review**.
6. **Cierre**: URL de la PR, progreso `N/M` tareas y resultado de los tests. El merge lo hace el humano.
