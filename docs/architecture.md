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
| Base de datos | **Cloud SQL para PostgreSQL 17** | Datos multi-tenant, relaciones N:M (trabajadores–perfiles, perfiles–puestos), cuadrantes y saldos anuales. Instancia `turnix-<entorno>-db` con la base de datos `turnix`, solo IP privada y autenticación IAM sin contraseñas (ver §4 y [ADR 0003](adr/0003-acceso-privado-base-de-datos.md)). |
| Red privada | **VPC** con acceso privado a servicios | `turnix-<entorno>-vpc` con la subred `turnix-<entorno>-run` para la salida de Cloud Run (Direct VPC egress) y el rango de acceso privado a servicios de Cloud SQL. |
| Backend API | **Cloud Run (service)** | API REST en Python (FastAPI): configuración, periodos, peticiones, validación en tiempo real del editor manual, publicación, exportación PDF / Excel / CSV / ICS y orquestación del solver. |
| Administración del back | **Cloud Run (job)** | `turnix-<entorno>-back-admin`: misma identidad, red y configuración de BD que el back, para que un operador ejecute comandos del back contra la BD privada con `gcloud run jobs execute` (ver §4). |
| Motor de cálculo | **Cloud Run (service, privado)** | Microservicio Python + OR-Tools CP-SAT dedicado en exclusiva a resolver cuadrantes. Una petición por instancia. |
| Cola asíncrona | **Cloud Tasks** | Desacopla el back del solver; reintentos y control de concurrencia de los cálculos. |
| Frontend web | **Firebase Hosting** | SPA responsive (React.js + TypeScript + Tailwind CSS + Radix UI), estáticos con CDN global. |
| Autenticación | **Firebase Auth / Identity Platform** | Solo identidad de usuarios (uid y email), con email y contraseña y sin autorregistro. Los roles (Superadministrador / Administrador / Trabajador) y la pertenencia a cada Servicio los gestiona el back en su base de datos (ver §4 y [ADR 0002](adr/0002-autorizacion-bd-servicio-en-ruta.md)). |
| Secretos | **Secret Manager** | Secretos de la aplicación inyectados como variables de entorno en Cloud Run cuando los haya. No guarda credenciales de BD: el back se autentica en Cloud SQL con IAM y no existe ninguna contraseña de BD ([ADR 0003](adr/0003-acceso-privado-base-de-datos.md)). |
| Imágenes | **Artifact Registry** | Imágenes de contenedor de `back` y `solver`. |
| Observabilidad | **Cloud Logging / Monitoring** | Logs estructurados, métricas y alertas (p. ej. tiempos del solver frente al SLA). |
| CI/CD | **GitHub Actions + Workload Identity Federation** | Comprobaciones en cada Pull Request y despliegue automático y verificado desde `main`, sin claves de larga duración (ver §7, §4 y [ADR 0001](adr/0001-ci-cd-github-actions-wif.md)). Despliega el front (Firebase Hosting) y el back (Cloud Run) con workflows independientes; el `solver` aún no. |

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

- **Identidad (Firebase):** el front obtiene un ID token de Firebase y lo envía en `Authorization: Bearer`. El back lo verifica localmente con `firebase-admin`. Firebase **solo identifica** (uid y email): no se usan *custom claims* para roles ni Servicios. Sin token, o con un token inválido o caducado, el back responde `401`. Decisión en el [ADR 0002](adr/0002-autorizacion-bd-servicio-en-ruta.md); contrato en [`docs/contracts/README.md`](contracts/README.md#autenticación-bearerauth).
- **Autorización en la base de datos, en cada petición:** con el uid verificado, el back consulta en su propia base de datos el usuario, su estado y sus permisos. La tabla `users` del back es la fuente de verdad del usuario: guarda su uid de Firebase, email, nombre, si es superadministrador (`is_super_admin`) y si está activo (`is_active`); el back no lee el email ni los roles del token para autorizar. Un uid que no existe en la BD o un usuario desactivado reciben `403`. Retirar un acceso o un rol tiene efecto inmediato, sin esperar a que caduque el token.
- **Aislamiento multi-tenant:** todas las tablas de datos de un Servicio llevan `service_id`; el back filtra siempre por el Servicio de la ruta (`service_id`), después de comprobar que el usuario autenticado tiene acceso a él. Como defensa adicional se evaluará Row-Level Security de PostgreSQL (ADR pendiente).
- **Roles y Servicio en la ruta:** administradores y trabajadores solo operan en el Servicio al que pertenecen. El superadministrador (`SuperAdmin`) no pertenece a ningún Servicio: crea Servicios y sus administradores y opera en el Servicio que elija con los mismos permisos que su administrador (PRD §3). Los endpoints que operan sobre datos de un Servicio siguen el patrón `/api/v1/services/{service_id}/...`: el Servicio sobre el que se opera es el `service_id` de la ruta, y el cambio de Servicio del `SuperAdmin` es cambiar ese `service_id`. Antes de cualquier acceso a datos el back comprueba la pertenencia al Servicio (o el rol `SuperAdmin`) y los repositorios filtran por ese `service_id`; nunca se mezclan datos de Servicios distintos en una misma operación.
  - Sin pertenencia al Servicio ni rol `SuperAdmin`: `404`, igual que para un Servicio inexistente (no se revela si existe).
  - Con acceso al Servicio pero sin el rol que exige la operación: `403`.
  - Fuera de `/api/v1/services/{service_id}` solo hay rutas sin tenant: `GET /api/v1/me`, el alta de Servicios y `/internal/*`, además de las públicas `GET /health` y `GET /api/v1/ping`.
- **Sin autorregistro:** las cuentas las crea solo el back con el Admin SDK de Firebase; el registro público está desactivado en Firebase y el front no ofrece registro. El primer superadministrador de cada entorno se crea con el comando `turnix-back create-superadmin` del back, ejecutado en el job de administración ([guía](guides/first-superadmin.md)).
- El solver solo acepta invocaciones de la service account de Cloud Tasks; los endpoints `/internal/*` del back solo aceptan la service account del solver.
- **Base de datos privada y sin contraseñas** ([ADR 0003](adr/0003-acceso-privado-base-de-datos.md)):
  - Cloud SQL (`turnix-<entorno>-db`, PostgreSQL 17) no tiene IP pública y solo acepta conexiones cifradas. El servicio del back y su job de administración salen a la VPC del entorno con **Direct VPC egress** (`PRIVATE_RANGES_ONLY`, sin conector de VPC) y se conectan con el **Cloud SQL Python Connector** por IP privada y **autenticación IAM**: el usuario de la BD es la propia service account del back (`turnix-<entorno>-back@<proyecto>.iam`).
  - El back recibe en claro `DB_INSTANCE_CONNECTION_NAME` (`<proyecto>:<región>:turnix-<entorno>-db`), `DB_NAME` (`turnix`) y `DB_USER` (su usuario IAM). No existe ninguna contraseña de BD, ni en Secret Manager ni en el estado de Terraform.
  - La service account de ejecución del back `turnix-<entorno>-back` tiene exactamente tres roles de proyecto: `roles/cloudsql.client` y `roles/cloudsql.instanceUser` (conexión con autenticación IAM) y `roles/firebaseauth.admin` (crear cuentas y enlaces de contraseña con el Admin SDK). Verificar ID tokens no necesita permisos.
  - El solver y las service accounts de despliegue no tienen acceso a Cloud SQL.
  - Los comandos de administración del back (p. ej. el alta del primer superadministrador) se ejecutan en el job `turnix-<entorno>-back-admin`, dentro de la VPC y con la identidad del back; su salida queda en Cloud Logging. Nadie se conecta a la BD desde su equipo.
  - Las personas autorizadas (variable `db_studio_users` del entorno, con los emails fuera del repositorio) consultan la BD con **Cloud SQL Studio** desde la consola, con su propio usuario IAM (`roles/cloudsql.studioUser` y `roles/cloudsql.instanceUser`), sin VM, túneles ni contraseñas. Pasos iniciales en la [guía de despliegue en `dev`](guides/deploy-dev.md#44-autenticación-y-base-de-datos-pasos-manuales).
- Ningún secreto en el repositorio ni en el estado de Terraform en claro.
- **Identidad de despliegue sin claves:** GitHub Actions se autentica en Google Cloud con Workload Identity Federation (OIDC), sin claves de service account ni secretos de larga duración. El proveedor de identidad solo acepta tokens del repositorio identificado por su **id numérico** (no por su nombre) y de la rama `refs/heads/main`; solo ese repositorio puede suplantar las service accounts de despliegue, una por componente:
  - `turnix-<entorno>-front-deploy` (front): únicamente `roles/firebasehosting.admin` y `roles/serviceusage.serviceUsageConsumer` a nivel de proyecto y ningún rol primitivo.
  - `turnix-<entorno>-back-deploy` (back): **solo roles a nivel de recurso**, ninguno de proyecto ni primitivo: `roles/artifactregistry.writer` sobre el repositorio de imágenes `turnix-<entorno>-images`, `roles/run.developer` sobre el servicio `turnix-<entorno>-back` y `roles/iam.serviceAccountUser` sobre la service account de ejecución `turnix-<entorno>-back` (necesario para desplegar revisiones que se ejecutan como ella). La SA del front no recibe ninguno de estos roles.

  Solo los jobs de despliegue piden el token OIDC (`id-token: write`). Ver [ADR 0001](adr/0001-ci-cd-github-actions-wif.md).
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

Decisión documentada en [ADR 0001](adr/0001-ci-cd-github-actions-wif.md). Cubre el front y el back; el `solver` reutilizará el mismo patrón en un cambio posterior.

- **Pull Request** contra `develop` o `main` → workflow `ci.yml`: comprobaciones del front (`lint`, `typecheck`, `test`, `build` y e2e con accesibilidad), comprobaciones del back (`ruff check`, `ruff format --check`, `mypy`, `pytest` y contrato OpenAPI al día) y validación de los propios workflows. No despliega nada ni obtiene credenciales de Google Cloud.
- **Push a `main`** (merge de `release/*` o `hotfix/*`, o `workflow_dispatch` sobre `main`) → dos workflows **independientes** que se ejecutan en paralelo; ninguno espera al otro ni depende de su resultado:
  - `deploy-front.yml`: repite las comprobaciones del front y, solo si pasan, publica el front en Firebase Hosting del entorno **`dev`** con `front/scripts/deploy.sh` y comprueba que la URL publicada responde (raíz y ruta profunda con HTTP 200 y `Turnix` en el `<title>`).
  - `deploy-back.yml`: repite las comprobaciones del back y, solo si pasan, calcula la versión con `back/scripts/back-version.sh`, construye y sube la imagen a Artifact Registry y la despliega en el servicio Cloud Run `turnix-dev-back` con `back/scripts/deploy-back.sh` (los scripts de publicación del back viven en su carpeta, como `front/scripts/deploy.sh`), y verifica con `.github/scripts/verify-back.sh` que `/health` responde HTTP 200 y que `/api/v1/ping` responde HTTP 200 con exactamente la versión publicada (con reintentos acotados).
- **Versión publicada del back:** `<X.Y.Z>-<sha7>`, la `version` de `[project]` en `back/pyproject.toml` seguida de los 7 primeros caracteres del commit (p. ej. `0.3.0-3f2c1ab`). Es la etiqueta de la imagen y el `APP_VERSION` que devuelve `/api/v1/ping`; la publicación manual con `deploy-back.sh` usa el mismo valor por defecto.
- Las comprobaciones se definen una sola vez por componente (`front-checks.yml` y `back-checks.yml`, workflows reutilizables) y actúan como puerta del despliegue: si fallan, no se publica nada y el entorno conserva la versión anterior.
- Un solo despliegue a la vez por entorno **y componente**: cada workflow tiene su grupo de concurrencia (`deploy-front-dev`, `deploy-back-dev`) sin cancelación; un despliegue en curso no se cancela ni se solapa con el siguiente del mismo componente. Al ser independientes, durante un despliegue puede haber una ventana corta con front nuevo y back anterior (o viceversa); se acepta porque los cambios del contrato son aditivos y versionados (`/api/v1`).
- Los identificadores del entorno (proyecto, región, site, proveedor de identidad, service accounts de despliegue y URL del back) y la configuración web de Firebase que recibe el build del front (API key web y `authDomain`, públicas; §8.1) son variables del entorno `dev` de GitHub, no están en el código.
- Mientras no exista `prod`, `main` despliega en `dev`; cuando exista, pasará a desplegar en `prod` en otro cambio.

```mermaid
flowchart LR
    PR["Pull Request contra develop o main"] --> CI["ci.yml: comprobaciones del front y del back + validación de workflows"]
    CI --> FIN1["Check en verde o en rojo, sin despliegue"]
    MAIN["Push a main"] --> CHKF["deploy-front.yml / checks: comprobaciones del front"]
    MAIN --> CHKB["deploy-back.yml / checks: comprobaciones del back"]
    CHKF -->|fallan| STOPF["No se despliega; el site conserva la versión anterior"]
    CHKF -->|pasan| AUTHF["deploy: WIF con la SA de despliegue del front"]
    AUTHF --> PUBF["front/scripts/deploy.sh en Firebase Hosting de dev"]
    PUBF --> VERF["Verificación de la URL publicada"]
    CHKB -->|fallan| STOPB["No se despliega; turnix-dev-back conserva la revisión anterior"]
    CHKB -->|pasan| VERS["back/scripts/back-version.sh: versión X.Y.Z-sha7"]
    VERS --> AUTHB["deploy: WIF con la SA de despliegue del back"]
    AUTHB --> PUBB["back/scripts/deploy-back.sh: imagen en Artifact Registry y revisión en Cloud Run"]
    PUBB --> VERB["verify-back.sh: /health 200 y versión de /api/v1/ping"]
```

Configuración, primer despliegue y vuelta atrás: [guía de despliegue en `dev`](guides/deploy-dev.md) ([§11](guides/deploy-dev.md#11-despliegue-continuo)).

## 8. Arquitectura del front

Decisión documentada en [ADR 0004](adr/0004-arquitectura-front.md); reglas de trabajo, estructura real y comandos en [`front/AGENTS.md`](../front/AGENTS.md). Es la organización interna de la SPA de la capa *Frontend web* de §2, que consume la API del back a través de un cliente **generado** desde [`docs/contracts/openapi.yaml`](contracts/openapi.yaml) (`pnpm generate:api`).

El código de `front/src/` se organiza solo en estas capas, más `main.tsx` (arranque):

- `app/`: router, providers, layouts, modelo de navegación y páginas transversales (p. ej. la página «no encontrada»). Ver [Navegación y layout](#82-navegación-y-layout).
- `api/`: cliente generado, `client.ts` y hooks de TanStack Query por operación.
- `auth/`: sesión con Firebase Auth (cambio `front-auth`, issue #28): la interfaz `AuthGateway`, su adaptador de Firebase (`firebaseAuthGateway.ts`, único fichero que importa el SDK) y `AuthProvider` / `useSession`. Ver [Sesión y acceso en el front](#81-sesión-y-acceso-en-el-front).
- `features/<nombre>/`: una carpeta por funcionalidad.
- `components/`: UI reutilizable sin dominio ni datos.
- `i18n/`: textos visibles (`es.json`) y su inicialización.
- `lib/`: utilidades puras (configuración, fechas, formato) y el módulo de datos de visualización del navegador (`displayStorage.ts`).
- `test/`: `renderWithProviders`, servidor MSW y handlers; solo la importan los tests.

Dependencias permitidas entre capas (una flecha indica «puede importar de»; cada capa puede importar también de sí misma, y una `feature` solo de la suya, nunca de otra):

```mermaid
flowchart TD
    MAIN["main.tsx"] --> APP["app/"]
    MAIN --> I18N["i18n/"]
    APP --> FEAT["features/(nombre)/"]
    APP --> AUTH["auth/ (sesión con Firebase Auth)"]
    APP --> API["api/"]
    APP --> COMP["components/"]
    APP --> I18N
    APP --> LIB["lib/"]
    FEAT --> AUTH
    FEAT --> API
    FEAT --> COMP
    FEAT --> I18N
    FEAT --> LIB
    AUTH --> API
    AUTH --> I18N
    AUTH --> LIB
    COMP --> I18N
    COMP --> LIB
    API --> LIB
    TESTS["tests *.test.ts(x)"] -.-> TEST["test/"]
```

Las reglas no negociables (fronteras entre capas, ficheros fuera de capa, textos solo desde i18n, construcciones prohibidas como `console`, `dangerouslySetInnerHTML` o `export default`, almacenamiento del navegador acotado a un módulo, cliente generado al día, cobertura mínima del 80 % y JavaScript inicial ≤ 250 kB gzip) se validan automáticamente en tres momentos:

| Momento | Mecanismo | Qué ejecuta |
|---|---|---|
| **Edición** (agentes de Claude Code) | Hook `PostToolUse` en `.claude/settings.json` → `.claude/hooks/front-lint.sh` | ESLint sobre cada fichero `.ts`/`.tsx` de `front/` editado; los errores vuelven al agente como bloqueo. |
| **Commit** | `.githooks/pre-commit`, cuando el commit toca `front/` | `pnpm lint` y `pnpm typecheck` del front; rechaza el commit si fallan o si no hay `pnpm`. |
| **Pull Request** | `front-checks.yml` (reutilizado por `ci.yml` y `deploy-front.yml`, §7) | `pnpm lint`, `typecheck`, `test` (con cobertura), `build` (con presupuesto de bundle) y `test:e2e`. Las validaciones cuelgan de estos comandos, así que los workflows no cambian. |

**Almacenamiento del navegador** ([ADR 0005](adr/0005-datos-visualizacion-almacenamiento-navegador.md), que enmienda esa regla del ADR 0004): `localStorage` y `sessionStorage` solo se permiten en `front/src/lib/displayStorage.ts` (y en su test), y solo para datos de visualización; hoy, el menú lateral plegado o desplegado, bajo la clave `turnix.displayPreferences`. El lint los rechaza en cualquier otro fichero, y `window.localStorage` / `window.sessionStorage` en todos. Nunca tokens, datos personales ni datos de un Servicio.

Un cambio de `docs/contracts/openapi.yaml` deja el cliente generado desactualizado y hace fallar `pnpm lint` del front hasta que una tarea de `front` ejecute `pnpm generate:api` (ver [ADR 0004](adr/0004-arquitectura-front.md)).

### 8.1. Sesión y acceso en el front

Cambio de OpenSpec `front-auth` (issue #28, spec `web-auth`); detalle de ficheros y arnés de tests en [`front/AGENTS.md`](../front/AGENTS.md) y desarrollo local con el emulador en [`front/README.md`](../front/README.md) y en la [guía de arranque local](guides/local-dev.md) (`arch/scripts/dev-local.sh`). El front solo **identifica** con Firebase Auth; la autorización es siempre del back (§4).

- **Sesión con Firebase Auth.** `AuthProvider` escucha al `AuthGateway` (`onIdTokenChanged` del SDK) y expone con `useSession` el estado `loading` / `signedIn` (con `forbidden`) / `signedOut` (con `reason: 'expired'` tras un `401`). El SDK conserva la sesión al recargar con su persistencia por defecto; el código propio no guarda tokens. Inicio de sesión con email y contraseña en `/login` y recuperación de contraseña en `/recuperar-contrasena` (confirmación neutra, exista o no la cuenta); no hay registro.
- **Guarda de rutas como UX, no como seguridad.** `RequireSession` envuelve todas las rutas salvo `/login` y `/recuperar-contrasena`: en `loading` muestra «Cargando…», sin sesión lleva a `/login` con la ruta pedida en el `state` del router (no en la URL, así que un enlace externo no elige el destino) y, tras entrar, vuelve a ella; con `forbidden` muestra «Acceso no autorizado». Ocultar una pantalla no protege ningún dato: lo hace el back en cada petición.
- **ID token en cada llamada al back.** `api/` no puede importar `auth/` (§8), así que `AuthProvider` registra la sesión en el cliente de API con `configureApiAuth` (`front/src/api/client.ts`): un middleware de `openapi-fetch` añade `Authorization: Bearer <ID token>` (el SDK lo refresca) a toda petición y avisa de las respuestas `401` y `403`.
- **Reacción a `401` / `403`.** Un `401` cierra la sesión y lleva al inicio de sesión con el aviso «Tu sesión ha caducado»; un `403` deja la sesión iniciada en modo `forbidden` y muestra «Acceso no autorizado» con la opción de cerrar sesión. Al cerrar sesión se vacía la caché de TanStack Query para no mostrar datos de otro usuario.
- **Nombre del usuario.** Con sesión y sin `403`, `RequireSession` pide `GET /api/v1/me` en todas las rutas protegidas, dentro o fuera de un servicio. Dentro de un servicio, el bloque de la barra superior muestra el nombre del Servicio actual y, debajo, el `name` devuelto, con un círculo con las iniciales; por debajo de 768 px solo se ve el círculo, y el Servicio y el nombre siguen en su nombre accesible y en su menú. El menú del bloque ofrece el cambio de servicio (solo si el usuario tiene más de uno) y «Cerrar sesión». Mientras `/me` carga o si falla, el bloque no muestra nombre ni iniciales, pero su menú funciona igual; si falla, los dos layouts avisan de que no se han podido cargar sus datos, con «Reintentar». Fuera de un servicio no hay bloque de usuario: «Cerrar sesión» se ofrece en «Elige un servicio» y en «Acceso no autorizado». Detalle del layout en [Navegación y layout](#82-navegación-y-layout).
- **Configuración web de Firebase en el build.** El front recibe en el build `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` y `VITE_FIREBASE_PROJECT_ID` (configuración **pública** que va en el bundle; no son secretos). En `dev` salen de la app web de Firebase que crea Terraform en [`arch/modules/hosting/`](../arch/modules/hosting/README.md) (salidas `firebase_api_key` y `firebase_auth_domain` de `arch/envs/dev`) y llegan a `deploy-front.yml` como variables `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN` y `GCP_PROJECT_ID` del entorno `dev` de GitHub (§7; [guía de despliegue](guides/deploy-dev.md#113-entorno-dev-de-github-y-sus-variables)). `front/scripts/deploy.sh` no publica nada si falta alguna y, si la aplicación arranca sin ellas, muestra «La aplicación no está configurada» en lugar de una pantalla en blanco. En local, `VITE_FIREBASE_AUTH_EMULATOR_URL` conecta con el emulador de Firebase Auth.

### 8.2. Navegación y layout

Cambio de OpenSpec `navigation-layout` (issue #43, spec `web-navigation`); cómo añadir un área, una pestaña o una pantalla está en [`front/AGENTS.md`](../front/AGENTS.md). Es solo el esqueleto: el contenido de cada vista es un marcador «En progreso» (*Pendiente*: cada área tendrá su tarea).

- **El Servicio es el primer tramo de la URL.** Toda ruta de trabajo es `/<uuid del servicio>/<área>/…` (p. ej. `/<uuid>/servicio/guardias`). Aplica al front el [ADR 0002](adr/0002-autorizacion-bd-servicio-en-ruta.md): no hay «Servicio activo» guardado en ningún sitio, así que recargar, compartir un enlace o trabajar con dos pestañas en servicios distintos no depende de ningún estado oculto. Las rutas fijas (`/login`, `/recuperar-contrasena`, `/estado`, `/catalogo-ui`) no pueden confundirse con un UUID.
- **Servicio sin acceso.** `ServiceScope` (`front/src/app/`) comprueba que ese primer tramo es un servicio del usuario (sin distinguir mayúsculas de minúsculas) y lo publica con `useCurrentService()`. Si no lo es, muestra «Página no encontrada» sin menú y sin distinguir «no existe» de «sin acceso», igual que el `404` del back. Es solo UX: quien autoriza es el back en cada petición (§4).
- **Inicio.** `/` lleva a los Cuadrantes del servicio (`/<uuid>/cuadrantes`) si el usuario tiene acceso a uno solo; con varios muestra «Elige un servicio» y, con ninguno, un aviso y «Cerrar sesión». No se recuerda el último servicio usado.
- **Cambio de servicio.** Se hace desde el menú del bloque de la barra superior (§8.1) y es solo navegar: se conservan el área y la pestaña (`/A/servicio/guardias` → `/B/servicio/guardias`); desde una ficha se va a su área, porque el trabajador o el periodo no existen en el otro servicio.
- **Lista de servicios del usuario — *Pendiente*.** El contrato todavía no expone los servicios del usuario. `useMyServices` (`front/src/api/services.ts`) es **provisional**: no hace ninguna petición y devuelve un único «Servicio de ejemplo» con el UUID fijo `00000000-0000-4000-8000-000000000001`. Mientras sea así, en la aplicación no llegan a verse «Elige un servicio» ni el cambio de servicio (se cubren con tests unitarios). El endpoint, las tablas y sus tests de aislamiento son una issue aparte de contrato y back; cuando exista, el front solo cambia el origen de la lista.
- **Un único modelo de navegación.** `front/src/app/navigation.ts` declara las áreas, sus pestañas y sus fichas. De él salen el menú, las pestañas, el título, el modo ficha y las rutas, para que no puedan desincronizarse:

  | Área | Tramo | Pestañas del área | Ficha | Pestañas de la ficha |
  |---|---|---|---|---|
  | Cuadrantes | `cuadrantes` | — | Periodo: `cuadrantes/:periodId` | `peticiones` · `cuadrante` |
  | Plantilla | `plantilla` | — | Trabajador: `plantilla/:workerId` | `datos` · `contrato` · `actividades` · `equidad` |
  | Equidad | `equidad` | `anual` · `periodo` | — | — |
  | Servicio | `servicio` | `perfiles` · `mananas` · `guardias` · `calendario` | — | — |

- **Dos layouts.** Dentro de un servicio, `AppShell`: menú lateral, barra superior, pestañas y un único `<main>`. Fuera, `PlainLayout`: sin menú ni barra superior, con el logo arriba como enlace a `/`; lo usan el acceso, la comprobación de la sesión, «Acceso no autorizado», «Elige un servicio», `/estado`, `/catalogo-ui` y «Página no encontrada» fuera de un servicio.
- **Menú lateral plegable.** Cuatro entradas con icono y texto (Cuadrantes, Plantilla, Equidad y Servicio), con la activa marcada. Se pliega a solo iconos, que conservan su nombre accesible y lo muestran al pasar el ratón o al recibir el foco. Aparece desplegado la primera vez y recuerda el estado entre visitas, sea cual sea el servicio ([ADR 0005](adr/0005-datos-visualizacion-almacenamiento-navegador.md)).
- **Barra superior.** El título del área o de la ficha (el `<h1>` de la página) y el bloque con el Servicio y el usuario (§8.1).
- **Pestañas con URL.** Segundo y último nivel de navegación. Cada pestaña es un enlace con su propia ruta, así que funcionan el botón atrás, la recarga y los enlaces directos; una ruta sin pestaña (`/<uuid>/equidad`) redirige a la primera.
- **Modo ficha.** Las rutas de un trabajador y de un periodo muestran un enlace de vuelta al área («← Plantilla», «← Cuadrantes»), un título genérico («Trabajador», «Periodo») y sus propias pestañas. Los identificadores son textos opacos: el front no los valida ni pide datos con ellos. No hay tercer nivel.
- **Panel móvil.** Por debajo de 768 px el menú fijo se oculta y la barra ofrece «Abrir menú», que abre el menú como panel superpuesto; se cierra al navegar, con Escape, al pulsar fuera o con «Cerrar menú». Las pestañas se desplazan en horizontal.
- **Página de estado.** `/estado`, con sesión, fuera de cualquier servicio y sin menú: muestra el nombre, el entorno (`VITE_APP_ENV`) y el estado del API. Es la única página que llama a `GET /api/v1/ping` y sirve para comprobar front → back tras un despliegue ([guía](guides/deploy-dev.md#6-comprobación)).
- **Dependencias.** Iconos de `lucide-react` y tres primitivas de Radix UI: `@radix-ui/react-dropdown-menu` (menú del bloque de usuario), `@radix-ui/react-dialog` (panel móvil) y `@radix-ui/react-tooltip` (nombre de las entradas con el menú plegado).
- **Aislamiento entre Servicios.** Este layout no lee ni escribe datos de ningún Servicio. Cuando lleguen las pantallas reales, cada consulta de TanStack Query con datos de un Servicio llevará el `serviceId` en su clave, para que cambiar de servicio nunca muestre datos del anterior.
