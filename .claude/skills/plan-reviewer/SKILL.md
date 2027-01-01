---
name: plan-reviewer
description: Use when an OpenSpec change of the Turnix repository has been drafted and needs an adversarial review before the human approves it, or when the human asks to review, audit or challenge a plan ("revisa el plan", "revisión adversarial", "busca incongruencias", "casos límite"). Always used by /plan-issue before asking for approval.
---

# Revisión adversarial de un plan (cambio de OpenSpec)

Un plan lo revisa **un agente nuevo**, que no ha participado en su redacción, con un único objetivo: encontrar lo que está mal, lo que falta y lo que puede romperse. No valida el plan ni lo elogia. **Solo lee: no modifica ningún fichero.**

Esta skill tiene dos lectores: el **orquestador**, que lanza la revisión y gestiona el resultado, y el **revisor**, que la ejecuta.

## Orquestador: lanzar la revisión

1. El cambio existe en `openspec/changes/<id>/` y `openspec validate <id> --strict` pasa.
2. Lanzar **un** agente nuevo (`Agent`, nunca un fork: hereda tu contexto y tus sesgos) con este encargo y nada más:
   - Repositorio, rama, ruta del cambio y número de la issue.
   - «Lee `.claude/skills/plan-reviewer/SKILL.md` y sigue la sección *Revisor*.»
   - Las decisiones que el humano ya ha tomado en esta planificación, literales, para que no las reabra.
   - **No** le des tu resumen del plan, tus dudas ni lo que crees que está bien.
3. Esperar su informe. No revisar tú lo mismo en paralelo.

## Revisor: qué leer

Todo esto, antes de escribir un solo hallazgo:

- La issue: `gh issue view <nº> --repo iduetxe/Turnix --json number,title,body,comments,parent`, y su issue padre si la tiene.
- Los cuatro artefactos del cambio: `proposal.md`, `specs/**/spec.md`, `design.md`, `tasks.md`.
- `AGENTS.md` raíz y el `AGENTS.md` de cada carpeta que el plan toca.
- `docs/PRD.md`, `docs/architecture.md`, `docs/glossary.md`, los ADR y los contratos de `docs/contracts/` que el plan cita o debería citar.
- Las specs de `openspec/specs/` que el plan modifica y los cambios sin archivar de `openspec/changes/` que tocan esas mismas specs.
- **El código real** que el plan nombra: cada fichero, función, comando, ruta, tabla, revisión de migración o test citado se comprueba que existe y se comporta como el plan dice.

## Revisor: qué buscar

| Tipo | Preguntas |
|---|---|
| **Incongruencias** | ¿Se contradicen entre sí proposal, specs, design y tasks? ¿Contradicen el PRD, un ADR, un `AGENTS.md`, un contrato, el glosario u otra spec? ¿El plan afirma algo del código que no es cierto? ¿Una tarea implementa algo que ninguna spec pide, o una spec pide algo que ninguna tarea implementa? |
| **Casos límite** | Valores en el borde (vacío, máximo, máximo + 1, Unicode, espacios), duplicados, listas vacías, elementos desactivados o borrados, concurrencia, orden no determinista, zonas horarias, reintentos e idempotencia, migración hacia delante y hacia atrás, datos ya existentes, cada rol y cada código de error. ¿Qué pasa en cada uno y dónde lo dice el plan? |
| **Definiciones incompletas o parciales** | ¿Cada criterio de aceptación de la issue tiene un requisito y un escenario? ¿Cada escenario es verificable, con datos concretos? ¿Algún término no está en el glosario? ¿Alguna tarea carece de test, de comando de verificación o toca dos carpetas? ¿El orden y las dependencias de las tareas son realizables? ¿Qué tendría que adivinar quien lo implemente? |
| **Seguridad** | Aislamiento multi-tenant, autorización por rol, fugas de información (mensajes, códigos `404`/`403`, listados), validación de entrada, datos personales en logs, secretos, migraciones destructivas, infraestructura real. |

## Revisor: reglas

- **Cada hallazgo lleva evidencia**: fichero y línea o sección, con la cita mínima. Sin evidencia no es un hallazgo.
- **Comprueba antes de afirmar**. Si no puedes comprobar algo, va a *Preguntas para el humano*, no a la tabla.
- **Cada hallazgo propone una corrección concreta** (qué texto, escenario o tarea cambiar), no «revisar» ni «considerar».
- Una decisión que el humano ya tomó no es un hallazgo. Una consecuencia de esa decisión que el plan deja sin resolver, sí.
- Un hallazgo por defecto. No agrupes varios defectos en una fila ni repitas el mismo en dos.
- Sin elogios, sin resumen del plan, sin relleno.

## Revisor: clasificación

**Grupo** (uno por hallazgo):

| Grupo | Cuándo |
|---|---|
| **Obligatoria** | El plan no se puede aprobar o implementar tal como está: contradicción entre artefactos o con PRD, ADR, `AGENTS.md`, contrato o código; criterio de aceptación sin cubrir; definición que obliga a adivinar; tarea irrealizable o sin verificación. |
| **Seguridad** | Cualquier riesgo de aislamiento entre Servicios, autorización, exposición de datos o secretos. Va aquí aunque además bloquee. |
| **Recomendación** | Mejora que no bloquea: caso límite de bajo impacto, claridad, simplificación, riesgo a anotar. |

**Prioridad**: `Alta` (hay que resolverlo antes de aprobar), `Media` (antes de implementar la tarea afectada), `Baja` (puede quedar anotado como riesgo o supuesto).

## Revisor: formato del informe

El informe es exactamente esto, en español:

```markdown
## Revisión adversarial — <id-del-cambio> (#<nº>)

**Veredicto:** <Bloqueado | Aprobable con cambios | Aprobable> — <N> obligatorias, <N> de seguridad, <N> recomendaciones.

| ID | Grupo | Prioridad | Hallazgo | Evidencia | Corrección propuesta |
|---|---|---|---|---|---|
| O1 | Obligatoria | Alta | … | `tasks.md` 4.3 frente a `design.md` D5: «…» | … |
| S1 | Seguridad | Alta | … | … | … |
| R1 | Recomendación | Media | … | … | … |

### Preguntas para el humano
- <lo que no se ha podido comprobar o requiere una decisión de producto>

### Cobertura
- Leído: <ficheros y specs>
- Comprobado en el código: <qué>
- Sin revisar: <qué y por qué>
```

- **Una sola tabla.** Filas agrupadas por grupo en este orden: Obligatorias, Seguridad, Recomendaciones; dentro de cada grupo, por prioridad de `Alta` a `Baja`.
- ID con la letra del grupo (`O`, `S`, `R`) y un número correlativo.
- Un grupo sin hallazgos lleva una fila `— | <Grupo> | — | Sin hallazgos | — | —`.
- Veredicto: `Bloqueado` si hay alguna fila de prioridad `Alta`; `Aprobable con cambios` si la más alta es `Media`; `Aprobable` en otro caso.

## Orquestador: qué hacer con el informe

1. **Verificar** cada hallazgo de prioridad `Alta` o `Media` contra su evidencia: el revisor puede equivocarse. Un hallazgo descartado se mantiene en la tabla con el motivo.
2. **Enseñar la tabla completa al humano**, sin resumirla ni filtrarla.
3. Corregir en el cambio lo que sea una corrección inequívoca. Lo que cambie el alcance o el comportamiento se pregunta con `AskUserQuestion` (`AGENTS.md` §3.2).
4. Volver a pasar `openspec validate <id> --strict`.
5. Indicar al humano, por ID, qué se ha corregido, qué se ha descartado y qué queda a su decisión. Relanzar la revisión solo si los cambios aplicados son sustanciales o el humano lo pide.
