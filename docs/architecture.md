# Arquitectura de Turnix

> Estado: aceptada (diciembre 2026). Cualquier cambio se hace mediante un cambio de OpenSpec y un ADR en `docs/adr/`.

## 1. Principios

- **Sin servidores que mantener:** todo es gestionado (Cloud Run, Cloud SQL, Cloud Tasks, Firebase).
- **Escalar a cero:** si nadie usa la aplicación, el coste de cómputo es prácticamente nulo; se paga sobre todo el tiempo de cálculo del optimizador.
- **Desacoplar el cálculo:** las generaciones largas (3–4 meses, < 2 min) no bloquean peticiones HTTP.
- **Mínimo privilegio y aislamiento:** el solver no es público y no ve la base de datos; cada servicio tiene su propia service account.

## 2. Mapa de servicios

| Capa | Servicio GCP | Rol en Turnix |
|---|---|---|
| Base de datos | **Cloud SQL para PostgreSQL** | Datos multi-tenant, relaciones N:M (trabajadores–perfiles, perfiles–puestos), cuadrantes y saldos anuales. Solo IP privada. |
| Backend API | **Cloud Run (service)** | API REST en Python (FastAPI): configuración, periodos, peticiones, validación en tiempo real del editor manual, publicación, exportación PDF / Excel / CSV / ICS y orquestación del solver. |
| Motor de cálculo | **Cloud Run (service, privado)** | Microservicio Python + OR-Tools CP-SAT dedicado en exclusiva a resolver cuadrantes. Una petición por instancia. |
| Cola asíncrona | **Cloud Tasks** | Desacopla el back del solver; reintentos y control de concurrencia de los cálculos. |
| Frontend web | **Firebase Hosting** | SPA responsive (React.js + TypeScript + Tailwind CSS + Radix UI), estáticos con CDN global. |
| Autenticación | **Firebase Auth / Identity Platform** | Identidad de usuarios. Los roles (Administrador / Trabajador) y la pertenencia a cada Servicio los gestiona el back en su base de datos. |
| Secretos | **Secret Manager** | Credenciales de BD y demás secretos inyectados como variables de entorno en Cloud Run. |
| Imágenes | **Artifact Registry** | Imágenes de contenedor de `back` y `solver`. |
| Observabilidad | **Cloud Logging / Monitoring** | Logs estructurados, métricas y alertas (p. ej. tiempos del solver frente al SLA). |

## 3. Flujo de una generación de cuadrante

```mermaid
sequenceDiagram
    participant F as front
    participant B as back (Cloud Run)
    participant DB as Cloud SQL
    participant Q as Cloud Tasks
    participant S as solver (Cloud Run privado)

    F->>B: POST /periods/{id}/solver-runs
    B->>DB: crea SolverRun (status=queued) y snapshot de la entrada
    B->>Q: encola tarea (run_id, entrada versionada)
    B-->>F: 202 Accepted (run_id)
    Q->>S: POST /solve (OIDC)
    S->>B: POST /internal/solver-runs/{id}/progress (OIDC)
    S->>B: POST /internal/solver-runs/{id}/result (OIDC)
    B->>DB: guarda borrador / diagnóstico, status=done|infeasible|failed
    F->>B: GET /solver-runs/{id} (polling)
```

- La entrada del solver es **autocontenida**: el back construye un snapshot con todo lo necesario y lo guarda junto a la ejecución para poder reproducirla.
- El endpoint del solver es **idempotente por `run_id`**: Cloud Tasks puede reintentar.
- El resultado se guarda como **borrador**; solo la publicación consolida los contadores en el histórico anual.

## 4. Seguridad

- El front obtiene un ID token de Firebase y lo envía en `Authorization: Bearer`. El back lo verifica con `firebase-admin`.
- **Aislamiento multi-tenant:** todas las tablas de datos de un Servicio llevan `service_id`; el back filtra siempre por el tenant del usuario autenticado. Como defensa adicional se evaluará Row-Level Security de PostgreSQL (ADR pendiente).
- El solver solo acepta invocaciones de la service account de Cloud Tasks; los endpoints `/internal/*` del back solo aceptan la service account del solver.
- Cloud SQL sin IP pública; acceso desde Cloud Run por conector / VPC.
- Ningún secreto en el repositorio ni en el estado de Terraform en claro.
- No se almacenan datos clínicos ni de pacientes.

## 5. Entornos

- `dev` y `prod`, en proyectos GCP separados.
- Región por defecto: `europe-southwest1` (Madrid), para mantener los datos en la UE.

## 6. Contratos

Viven en [`docs/contracts/`](contracts/):

- `openapi.yaml` — API pública del back consumida por el front.
- `solver-input.schema.json` / `solver-output.schema.json` — contrato back ↔ solver (versionado con `schema_version`).
- `solver-callbacks.md` — endpoints internos de progreso y resultado.
