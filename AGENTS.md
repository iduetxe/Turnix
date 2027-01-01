# AGENTS.md — Turnix (raíz del monorepo)

Este fichero define la estructura del proyecto, cómo se trabaja con especificaciones y cómo se reparte la implementación entre agentes. Lo leen **todos** los agentes que trabajen en este repositorio antes de hacer nada.

## 1. Qué es Turnix

Turnix es una aplicación web multi-tenant para generar y gestionar cuadrantes de guardias y jornada ordinaria de servicios con perfiles especializados (hospitales, emergencias, soporte crítico...). Un motor de optimización con restricciones (OR-Tools CP-SAT) genera cuadrantes de 1 a 4 meses que respetan reglas duras y equilibran la equidad anual por día de la semana.

**Fuente de verdad del producto:** [`docs/PRD.md`](docs/PRD.md). Si una especificación, tarea o instrucción contradice el PRD, se para y se pregunta; no se "interpreta".

## 2. Estructura del repositorio

```
Turnix/
├── AGENTS.md          ← este fichero (reglas globales y orquestación)
├── openspec/          ← especificaciones y cambios gestionados con OpenSpec
├── docs/              ← documentación (PRD, arquitectura, ADRs, contratos, guías)
│   └── AGENTS.md
├── back/              ← API y lógica de negocio (Python)
│   └── AGENTS.md
├── solver/            ← microservicio de optimización (Python + OR-Tools CP-SAT)
│   └── AGENTS.md
├── front/             ← aplicación web responsive
│   └── AGENTS.md
├── arch/              ← infraestructura como código (Terraform, Google Cloud)
│   └── AGENTS.md
└── .github/           ← CI/CD con GitHub Actions (responsabilidad de arch/)
```

### 2.1. Responsabilidad de cada carpeta

| Carpeta   | Responsabilidad | No hace |
|-----------|-----------------|---------|
| `docs/`   | PRD, arquitectura, decisiones (ADRs), contratos entre componentes, glosario, guías de usuario y de operación. | No contiene código ejecutable. |
| `back/`   | API para el front, autenticación y roles (Superadministrador / Administrador / Trabajador), aislamiento multi-tenant, persistencia, configuración del servicio, periodos, peticiones, validación en tiempo real de ediciones manuales, publicación, histórico anual, exportaciones (Excel/CSV, PDF, .ics) y orquestación de ejecuciones del solver. | No resuelve el modelo de optimización. |
| `solver/` | Construir y resolver el modelo CP-SAT a partir de una entrada autocontenida; devolver la solución, el progreso y, si no hay solución, un diagnóstico legible de las restricciones duras en conflicto. | No accede a la base de datos del back, no conoce usuarios ni tenants más allá del identificador que recibe, no guarda estado entre ejecuciones. |
| `front/`  | Interfaz web responsive: escritorio para configurar y editar cuadrantes; móvil para consultar turnos, matriz anual y enviar peticiones. | No contiene reglas de negocio autoritativas: toda validación definitiva la hace el back. |
| `arch/`   | Terraform para desplegar todo en Google Cloud: red, cómputo, base de datos, colas, secretos, IAM, observabilidad y entornos. También los workflows de CI/CD de `.github/` (workflows, sus scripts y sus tests): el agente de `arch/` es quien los modifica. | No contiene código de aplicación ni secretos en claro. |

### 2.2. Arquitectura de despliegue (Google Cloud)

Detalle completo en [`docs/architecture.md`](docs/architecture.md).

| Capa | Servicio GCP | Carpeta |
|---|---|---|
| Frontend web | Firebase Hosting (estáticos + CDN) | `front/` |
| Autenticación | Firebase Auth / Identity Platform | `front/` (login) + `back/` (verificación de tokens) |
| API | Cloud Run (service) — FastAPI | `back/` |
| Base de datos | Cloud SQL para PostgreSQL (IP privada) | `back/` (esquema y migraciones) |
| Cola asíncrona | Cloud Tasks | `back/` (encola) |
| Motor de cálculo | Cloud Run (service, privado) — Python + OR-Tools CP-SAT | `solver/` |
| Secretos | Secret Manager (inyectados como variables de entorno) | `arch/` |
| Infraestructura | Terraform | `arch/` |
| CI/CD | GitHub Actions + Workload Identity Federation (sin claves; ver [ADR 0001](docs/adr/0001-ci-cd-github-actions-wif.md)) | `arch/` (`.github/`) |

### 2.3. Fronteras y contratos entre componentes

```
front ──HTTPS + ID token Firebase──▶ back ──▶ Cloud SQL
                                      │  ▲
                        Cloud Tasks ◀─┘  │ callback (progreso / resultado, OIDC)
                             │           │
                             ▼           │
                           solver ───────┘
arch despliega todo.
```

- **front ↔ back:** API REST descrita con OpenAPI. El contrato publicado es la referencia; el front no depende de detalles internos del back. El front envía el ID token de Firebase; el back lo verifica y resuelve el rol y el tenant desde su propia base de datos.
- **back → solver:** el back crea una ejecución, la encola en Cloud Tasks y la tarea invoca al solver con una entrada **autocontenida y versionada** (plantilla, perfiles, regímenes, temporadas, peticiones, saldos anuales acumulados, salientes heredados del periodo anterior...).
- **solver → back:** el solver informa del progreso y entrega el resultado (asignación, métricas, diagnóstico) llamando a un endpoint interno del back autenticado con OIDC. El solver es sin estado y **no** tiene acceso a Cloud SQL.
- Los contratos (OpenAPI, esquemas de entrada/salida del solver) viven en `docs/contracts/` y se definen o modifican **siempre** a través de un cambio de OpenSpec, nunca de forma implícita desde una sola carpeta.
- Un componente **nunca** importa código de otro. Si dos componentes necesitan lo mismo, se define en el contrato y cada uno lo implementa por su lado.

## 3. Flujo de trabajo: tarea en GitHub → especificación con OpenSpec → GitFlow

### 3.1. Origen de las tareas: GitHub Project

**Todo trabajo nace de una tarea del proyecto de GitHub** [`iduetxe/projects/1`](https://github.com/users/iduetxe/projects/1), cuyos elementos son issues del repositorio `iduetxe/Turnix`. No se empieza ningún trabajo que no esté en el proyecto; si hace falta algo nuevo, se propone al humano para que lo añada.

Se consulta y actualiza con la CLI de GitHub (`gh` ≥ 2.31, con permiso `project`):

Estados del tablero (campo `Status`): **Todo** → **In Progress** → **Review** → **Done**.

```bash
# Tareas del proyecto con su estado y el ID del item (PVTI_...)
gh project item-list 1 --owner iduetxe --format json \
  -q '.items[] | {number: .content.number, title, status, id}'

# Detalle de una tarea
gh issue view <nº> --repo iduetxe/Turnix --comments

# Mover una tarea a "In Progress"
gh project item-edit --project-id PVT_kwHOAAoBUs4BxgQR \
  --id <PVTI_...> \
  --field-id PVTSSF_lAHOAAoBUs4BxgQRzhvYCVA \
  --single-select-option-id 47fc9ee4

# Dejar constancia del avance en la tarea
gh issue comment <nº> --repo iduetxe/Turnix --body "..."
```

IDs de las opciones de `Status`: `Todo` = `f75ad846`, `In Progress` = `47fc9ee4`, `Review` = `7be7d224`, `Done` = `98236657`. Si el tablero cambia, se obtienen con `gh project field-list 1 --owner iduetxe --format json`.

| Estado | Quién lo pone | Cuándo |
|---|---|---|
| **Todo** | Humano | Tarea definida y pendiente. |
| **In Progress** | IA | Al empezar a trabajar en la tarea (si la issue no está en el proyecto o no tiene estado, se informa al humano). |
| **Review** | IA | Al terminar la implementación: verificación en verde y PR abierta contra `develop` con `Closes #<nº>`. A partir de aquí la IA no sigue tocando la rama salvo que el humano pida cambios en la revisión. |
| **Done** | Humano (merge) | El humano revisa y hace merge de la PR; la issue se cierra sola por `Closes #<nº>`. |

- Los agentes **no** hacen merge, **no** cierran issues y **no** mueven tareas a **Done**.
- Si en la revisión el humano pide cambios, la tarea vuelve a **In Progress** mientras se corrigen y de nuevo a **Review** al terminar.
- Los agentes no crean, borran ni repriorizan tareas del proyecto sin permiso explícito del humano.

### 3.2. Especificación con OpenSpec

Todo trabajo funcional pasa por OpenSpec. No se escribe código de producto sin un cambio aprobado.

1. **Proponer** — a partir de la tarea de GitHub, se crea un cambio en `openspec/changes/<id-del-cambio>/` con `proposal.md`, `design.md` (si aplica), `tasks.md` y los deltas de especificación. Se trabaja a partir del PRD. El `proposal.md` enlaza la issue (`#<nº>`) y el `<id-del-cambio>` coincide con el slug de la rama.
2. **Validar** — `openspec validate <id-del-cambio>` debe pasar sin errores.
3. **Revisar y aprobar** — el humano aprueba la propuesta antes de implementar. Sin aprobación explícita no se pasa a implementación.
4. **Implementar** — según la sección 4 (agentes independientes por carpeta).
5. **Archivar** — una vez implementado, verificado y aceptado: `openspec archive <id-del-cambio>`, que consolida los deltas en `openspec/specs/`.

Reglas para escribir cambios:

- Las especificaciones se escriben en **español**.
- Cada requisito debe ser verificable (escenarios concretos con datos de ejemplo cuando se trate de reglas del motor).
- `tasks.md` agrupa las tareas **por carpeta** (`docs`, `back`, `solver`, `front`, `arch`), indicando dependencias entre grupos. Una tarea nunca toca dos carpetas.
- Cada tarea de `back` y `front` describe qué debe comprobar su test unitario. Al completarla, el agente añade la ruta del test: `- [x] 2.3 Calcular saliente tras guardia — test: tests/unit/domain/test_post_shift_rest.py`.
- Si un cambio afecta a un contrato entre componentes, la tarea de actualizar `docs/contracts/` va primero y el resto depende de ella.
- Un cambio = una capacidad coherente. Cambios pequeños y frecuentes antes que cambios enormes.

Comandos útiles: `openspec list`, `openspec list --specs`, `openspec show <item>`, `openspec validate <item>`, `openspec view`.

### 3.3. Ciclo completo de una tarea

Se ejecuta con dos commands: **`/plan-issue <nº>`** (pasos 1–3) y **`/implement-issue <nº>`** (pasos 4–5).

1. Elegir la tarea en el GitHub Project y moverla a **In Progress**.
2. Crear la rama `feature/<nº-issue>-<slug>` desde `develop` actualizado.
3. Proponer el cambio de OpenSpec (`<id-del-cambio>` = `<slug>`) en esa rama y esperar la aprobación del humano.
4. Implementar con agentes por carpeta (sección 4), con commits en la rama de feature.
5. Verificar (tests, lint, `openspec validate`), hacer push de la rama, abrir una PR contra `develop` con `Closes #<nº>` y mover la tarea a **Review**.
6. El humano revisa y hace el merge; la issue se cierra y la tarea pasa a **Done**. Tras el merge, se archiva el cambio de OpenSpec.

## 4. Implementación: un agente independiente por carpeta

La implementación **siempre** la ejecuta un agente independiente que trabaja dentro de su carpeta y bajo sus propias reglas.

### 4.1. Rol del agente de la raíz (orquestador)

- Toma la tarea del GitHub Project, crea la rama `feature/*` desde `develop` y mantiene el estado de la tarea en el tablero.
- Redacta y mantiene los cambios de OpenSpec, coordina el orden de implementación y revisa los resultados.
- **No escribe código** en `back/`, `solver/`, `front/` ni `arch/`.
- Para cada grupo de tareas de una carpeta, lanza un agente nuevo y le entrega:
  - el identificador del cambio de OpenSpec y las tareas concretas que le corresponden;
  - la ruta de su carpeta de trabajo;
  - los contratos de `docs/contracts/` que debe respetar;
  - lo que ya está hecho y lo que queda fuera de su alcance.
- Grupos de tareas sin dependencias entre sí (p. ej. `front` y `solver` una vez fijado el contrato) pueden lanzarse en paralelo.
- Al terminar cada agente, verifica que las tareas están marcadas en `tasks.md`, que los tests de esa carpeta pasan y que no se ha tocado nada fuera de su carpeta.

### 4.2. Reglas para los agentes de implementación

- Lo primero que hacen es leer este `AGENTS.md` y el `AGENTS.md` de su carpeta.
- Solo modifican ficheros **dentro de su carpeta**. No hacen commits ni marcan `tasks.md`: eso lo hace el orquestador tras verificar su trabajo.
- Trabajan en la rama `feature/*` que les indique el orquestador; nunca en `main` ni `develop`, y nunca crean ramas por su cuenta.
- Si para completar su tarea necesitan cambiar algo fuera de su carpeta (un contrato, otra carpeta, la especificación), **se detienen y lo reportan** al orquestador en lugar de hacerlo.
- Si la especificación es ambigua o contradice el PRD, se detienen y preguntan.
- Su informe final incluye: tareas completadas, ficheros modificados, comandos de verificación ejecutados con su resultado, y cualquier desviación o duda.

### 4.3. Jerarquía de instrucciones

1. Instrucciones explícitas del humano.
2. Este `AGENTS.md` (guardrails globales — ninguna carpeta puede relajarlos).
3. El `AGENTS.md` de la carpeta (stack, estilo, comandos, guardrails propios).
4. La especificación de OpenSpec del cambio en curso.

El `AGENTS.md` de cada carpeta define, como mínimo: stack y versiones, estructura interna, convenciones de código, comandos de instalación / test / lint / ejecución, estrategia de tests, definición de terminado y guardrails específicos.

## 5. Guardrails globales

Aplican a todas las carpetas sin excepción.

### Seguridad y datos
- **Aislamiento multi-tenant estricto:** ningún dato de un Servicio puede ser leído ni modificado desde otro. Toda consulta del back se filtra por tenant; cualquier cambio que toque esto requiere tests específicos de aislamiento.
- **Sin datos clínicos ni de pacientes.** Solo datos de plantilla, configuración y planificación.
- **Nunca** se suben secretos, credenciales, claves ni ficheros `.env` al repositorio. Los secretos se gestionan con Secret Manager (definido en `arch/`).
- Datos de ejemplo y tests: siempre ficticios.

### Reglas del producto
- Las **restricciones duras** del PRD (§4.1) son innegociables: ningún componente puede generar, aceptar ni publicar un cuadrante que las viole. El objetivo de éxito es **0 violaciones**.
- Toda cuota configurada es un **mínimo obligatorio** (no existen cuotas "ideales").
- Los turnos de apoyo de mañana **no generan saliente** y **no computan** en la equidad anual.
- SLA del solver: 1 mes (15–50 trabajadores) < 30 s; 3–4 meses < 2 min.

### Calidad
- Ningún cambio se da por terminado sin tests que lo cubran y sin pasar lint y tests de su carpeta.
- **Regla de test unitario obligatorio (`back/` y `front/`):** ninguna tarea se considera terminada si no tiene **al menos un test unitario** que compruebe el comportamiento que introduce o modifica. El test debe fallar sin la implementación y pasar con ella. Los tests de integración o e2e son adicionales; no sustituyen al unitario. El cómo concreto está en el `AGENTS.md` de cada carpeta.
- **Regla de test de integración en `back/`:** toda tarea del back que toque endpoints, repositorios, modelos, migraciones o consultas debe tener además **al menos un test de integración contra PostgreSQL levantado en local con Docker** (`docker compose`). Nunca contra Cloud SQL ni otra BD remota.
- No se añaden dependencias nuevas sin justificarlas en el `design.md` del cambio.
- No se desactivan tests, linters ni comprobaciones de tipos para "hacer pasar" algo.

### Git: GitFlow obligatorio
Siempre se sigue **GitFlow**. **Prohibido hacer commit directamente en `main` o `develop`**: todo llega a ellas mediante Pull Request.

| Rama | Sale de | Se integra en | Uso |
|---|---|---|---|
| `main` | — | — | Producción. Solo recibe merges de `release/*` y `hotfix/*`, cada uno con tag `vX.Y.Z`. |
| `develop` | `main` | — | Integración. Solo recibe merges de `feature/*`, `release/*` y `hotfix/*`. |
| `feature/<nº-issue>-<slug>` | `develop` | `develop` | Una por tarea del GitHub Project (p. ej. `feature/12-solver-contracts`). |
| `release/<X.Y.Z>` | `develop` | `main` y `develop` | Preparar una versión: solo correcciones, versionado y changelog. Se crea **siempre** con la skill [`create-release`](.claude/skills/create-release/SKILL.md) (`arch/scripts/create-release.sh`), que abre las PRs contra `main` y `develop` y, tras el merge en `main`, crea el tag. |
| `hotfix/<X.Y.Z>` | `main` | `main` y `develop` | Correcciones urgentes de producción. |

- Antes de cualquier commit, el agente comprueba la rama actual (`git branch --show-current`). Si es `main` o `develop`, **se detiene** y crea o cambia a la rama de trabajo que corresponda.
- **Hooks de Git versionados en `.githooks/`** que hacen cumplir estas reglas:
  - `pre-commit`: rechaza commits en `main` y `develop`. Además, si el commit toca `back/` o `docs/contracts/openapi.yaml`, ejecuta `uv run --frozen python -m turnix_back.openapi_export --check` desde `back/` y rechaza el commit si el contrato está desactualizado; se regenera con `cd back && uv run python -m turnix_back.openapi_export` y se añade al commit. Después, si el commit toca `back/` (no basta con tocar solo el contrato), ejecuta `uv run --frozen lint-imports` desde `back/` y rechaza el commit si se viola la arquitectura del back (import-linter); las violaciones se ven con `cd back && uv run lint-imports`. Ambas comprobaciones requieren `uv` en el `PATH` (sin él, esos commits se rechazan). Detalle en [`docs/contracts/README.md`](docs/contracts/README.md). Si el commit toca `front/`, ejecuta también `pnpm lint` y `pnpm typecheck` del front y lo rechaza si alguno falla; requiere `pnpm` en el `PATH` y las dependencias instaladas (`pnpm install` en `front/`). Los bloques son independientes: un commit que toca `back/` y `front/` pasa por los dos.
  - `commit-msg`: rechaza mensajes que no sigan `#<nº-issue> :: <explicación>` o cuya primera línea supere 72 caracteres (se permiten los `Merge`/`Revert`/`fixup!` automáticos de Git).
  - Activación obligatoria, una vez por clon:
    ```bash
    git config core.hooksPath .githooks
    git config core.commentChar ";"   # para que Git no trate "#2 :: ..." como comentario
    ```
  - Prohibido saltarse los hooks con `--no-verify`.
- **Hook de Claude Code** (`.claude/settings.json` → [`.claude/hooks/front-lint.sh`](.claude/hooks/front-lint.sh)): tras cada `Edit`/`Write`/`MultiEdit` de un `.ts` o `.tsx` de `front/` (salvo el cliente generado `schema.gen.ts`), pasa ESLint sobre ese fichero y, si hay errores, se los devuelve al agente como bloqueo para que los corrija. Sin `front/node_modules` solo avisa de ejecutar `pnpm install`. Test: `sh .claude/hooks/tests/front-lint_test.sh`.
- Toda rama de trabajo está ligada a una issue del GitHub Project; no hay ramas sin tarea.
- **Commits y PRs se hacen siempre con la skill [`commit-pr`](.claude/skills/commit-pr/SKILL.md).**
- Formato obligatorio del mensaje de commit (y del título de la PR): `#<nº-issue> :: <explicación>`, en español. Ejemplo: `#2 :: Creación inicial del harness y el esqueleto`.
- Commits pequeños y coherentes.
- Las PR se abren contra `develop` (o `main` para release/hotfix), con `Closes #<nº>` y un resumen de qué se ha hecho y cómo se ha verificado; después la tarea pasa a **Review**.
- Los agentes **nunca** hacen merge de PRs, ni `push --force`, ni reescriben historia, ni borran ramas remotas. El merge lo hace el humano.
- El `push` de la rama de trabajo solo se hace para abrir o actualizar su PR y con permiso del humano.

### Infraestructura
- Ningún agente ejecuta `terraform apply`, `destroy` ni comandos que modifiquen recursos reales de Google Cloud sin aprobación explícita del humano. `plan` y `validate` sí están permitidos.

## 6. Idioma y nomenclatura

- **Documentación y especificaciones:** español.
- **Código, identificadores y nombres de API:** inglés.
- **Mensajes de commit y PRs:** español, con el formato `#<nº-issue> :: <explicación>`.
- **Textos visibles para el usuario:** español (preparado para i18n).

**Glosario de dominio:** los nombres de dominio y su equivalente en código están en [`docs/glossary.md`](docs/glossary.md), que es la única fuente. Todos los componentes usan esos nombres en código para hablar igual.

- El glosario debe reflejar siempre los términos que realmente se usan en el código y la documentación. Si un cambio renombra, añade o retira un concepto de dominio, actualiza `docs/glossary.md` en el mismo cambio de OpenSpec.
- **Si aparece un término nuevo, el agente se detiene y pregunta al humano por su definición** (y, si no está claro, por su nombre en código) antes de añadirlo al glosario o usarlo en código. Nunca se inventa ni se deduce una definición.

## 7. Definición de terminado (global)

Un cambio de OpenSpec está terminado cuando:

1. Todas sus tareas en `tasks.md` están completadas y cada tarea de `back` o `front` indica el test unitario (o tests) que la verifica.
2. Lint, tipos y tests pasan en cada carpeta afectada.
3. Los contratos de `docs/contracts/` y la documentación de `docs/` reflejan el estado real.
4. `openspec validate` pasa.
5. Existe una PR desde `feature/*` contra `develop` con `Closes #<nº>` y la tarea está en **Review** en el GitHub Project.
6. El humano lo ha revisado, aceptado y ha hecho el merge.
7. Se ha archivado con `openspec archive`.
