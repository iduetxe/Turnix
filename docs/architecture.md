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
| Autenticación | **Firebase Auth / Identity Platform** | Identidad de usuarios. Los roles (Superadministrador / Administrador / Trabajador) y la pertenencia a cada Servicio los gestiona el back en su base de datos. |
| Secretos | **Secret Manager** | Credenciales de BD y demás secretos inyectados como variables de entorno en Cloud Run. |
| Imágenes | **Artifact Registry** | Imágenes de contenedor de `back` y `solver`. |
| Observabilidad | **Cloud Logging / Monitoring** | Logs estructurados, métricas y alertas (p. ej. tiempos del solver frente al SLA). |
| CI/CD | **GitHub Actions + Workload Identity Federation** | Comprobaciones en cada Pull Request y despliegue automático y verificado desde `main`, sin claves de larga duración (ver §7, §4 y [ADR 0001](adr/0001-ci-cd-github-actions-wif.md)). Hoy solo despliega el front. |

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
- **Roles y servicio activo:** el back resuelve en cada petición el rol del usuario y el Servicio sobre el que opera. Administradores y trabajadores solo operan en el Servicio al que pertenecen. El superadministrador (`PlatformAdmin`) no pertenece a ningún Servicio: crea Servicios y sus administradores y elige en cada momento el Servicio activo, en el que tiene los mismos permisos que su administrador. El back valida siempre ese Servicio activo y nunca mezcla datos de Servicios distintos en una misma operación (PRD §3). El mecanismo concreto para indicar el Servicio activo está *Pendiente* de definir en su cambio de OpenSpec.
- El solver solo acepta invocaciones de la service account de Cloud Tasks; los endpoints `/internal/*` del back solo aceptan la service account del solver.
- Cloud SQL sin IP pública; acceso desde Cloud Run por conector / VPC.
- Ningún secreto en el repositorio ni en el estado de Terraform en claro.
- **Identidad de despliegue sin claves:** GitHub Actions se autentica en Google Cloud con Workload Identity Federation (OIDC), sin claves de service account ni secretos de larga duración. El proveedor de identidad solo acepta tokens del repositorio identificado por su **id numérico** (no por su nombre) y de la rama `refs/heads/main`; solo ese repositorio puede suplantar la service account de despliegue del front, que tiene únicamente `roles/firebasehosting.admin` y `roles/serviceusage.serviceUsageConsumer` y ningún rol primitivo. Solo el job de despliegue pide el token OIDC (`id-token: write`). Ver [ADR 0001](adr/0001-ci-cd-github-actions-wif.md).
- No se almacenan datos clínicos ni de pacientes.

## 5. Entornos

- `dev` y `prod`, en proyectos GCP separados. Hoy solo existe `dev`, que es el destino del despliegue continuo desde `main` (§7).
- Región por defecto: `europe-southwest1` (Madrid), para mantener los datos en la UE.

## 6. Contratos

Viven en [`docs/contracts/`](contracts/):

- `openapi.yaml` — API pública del back consumida por el front.
- `solver-input.schema.json` / `solver-output.schema.json` — contrato back ↔ solver (versionado con `schema_version`).
- `solver-callbacks.md` — endpoints internos de progreso y resultado.

## 7. Despliegue continuo

Decisión documentada en [ADR 0001](adr/0001-ci-cd-github-actions-wif.md). Hoy cubre solo el front; `back` y `solver` reutilizarán el mismo patrón en cambios posteriores.

- **Pull Request** contra `develop` o `main` → workflow `ci.yml`: comprobaciones del front (`lint`, `typecheck`, `test`, `build` y e2e con accesibilidad) y validación de los propios workflows. No despliega nada ni obtiene credenciales de Google Cloud.
- **Push a `main`** (merge de `release/*` o `hotfix/*`) → workflow `deploy-front.yml`: repite las mismas comprobaciones y, solo si pasan, publica el front en Firebase Hosting del entorno **`dev`** con `front/scripts/deploy.sh` y comprueba que la URL publicada responde (raíz y ruta profunda con HTTP 200 y `Turnix` en el `<title>`).
- Las comprobaciones se definen una sola vez (`front-checks.yml`, workflow reutilizable) y actúan como puerta del despliegue.
- Un solo despliegue a la vez por entorno: un despliegue en curso no se cancela ni se solapa con el siguiente.
- Los identificadores del entorno (proyecto, site, proveedor de identidad y service account) son variables del entorno `dev` de GitHub, no están en el código.
- Mientras no exista `prod`, `main` despliega en `dev`; cuando exista, pasará a desplegar en `prod` en otro cambio.

```mermaid
flowchart LR
    PR["Pull Request contra develop o main"] --> CI["ci.yml: comprobaciones del front + validación de workflows"]
    CI --> FIN1["Check en verde o en rojo, sin despliegue"]
    MAIN["Push a main"] --> CHK["deploy-front.yml / checks: comprobaciones del front"]
    CHK -->|fallan| STOP["No se despliega; el site conserva la versión anterior"]
    CHK -->|pasan| AUTH["deploy: credenciales de corta duración por Workload Identity Federation"]
    AUTH --> PUB["front/scripts/deploy.sh en Firebase Hosting de dev"]
    PUB --> VER["Verificación de la URL publicada"]
```

Configuración, primer despliegue y vuelta atrás: [guía de despliegue en `dev`](guides/deploy-dev.md).
