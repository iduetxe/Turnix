# Design

## Context

`arch/` solo contiene su `AGENTS.md`: no hay Terraform, estado ni módulos. El proyecto GCP de `dev` ya existe (lo crea el humano con su facturación). En la máquina de trabajo hay `checkov`, pero **no** `terraform`, `tflint` ni la CLI de Firebase: son requisitos previos de la implementación. Motivación en `proposal.md`; requisitos en `specs/`.

## Goals / Non-Goals

**Goals:**
- Fijar la estructura de `arch/` (`bootstrap/`, `modules/`, `envs/`) que reutilizarán los siguientes cambios.
- Validar el flujo completo de despliegue en `dev` con el mínimo de recursos.
- Tener tests automáticos de Terraform que no necesiten credenciales ni tocar GCP.

**Non-Goals:**
- Funcionalidad del front (router, Firebase Auth, cliente de API, pantallas del PRD) y pipeline CI/CD.
- Cuentas de servicio de despliegue o Workload Identity Federation (llegarán con CI/CD).
- `prod`.

## Decisions

### D1. Bootstrap con estado local, entornos con backend GCS
`bootstrap/` crea el bucket del estado, así que no puede guardar su estado en él: usa estado local que **no** se versiona (`.gitignore`), y se re-aplica de forma idempotente si se pierde (o se importa, con aprobación). `envs/dev` usa `backend "gcs"` con configuración parcial: el `bucket` llega por `-backend-config=backend.hcl` y el prefijo `envs/dev` va en el código. GCS ofrece bloqueo de estado nativo.
*Alternativa:* migrar el estado del bootstrap al propio bucket tras crearlo. Se descarta por ahora: añade un paso manual frágil para un único recurso.

### D2. Firebase Hosting mediante `google-beta`
`google_firebase_project` y `google_firebase_hosting_site` solo existen en `google-beta`. Providers `hashicorp/google` y `hashicorp/google-beta` fijados con `~>` a la misma versión mayor en `versions.tf`, más `.terraform.lock.hcl` versionado. Las APIs se habilitan en el bootstrap (`google_project_service`, `disable_on_destroy = false`), no en el módulo, para que destruir `dev` nunca deshabilite APIs.

### D3. El front se publica con Firebase CLI, fuera del estado de Terraform
Terraform crea el site; `front/` publica su build. `front/firebase.json` (versionado) declara `hosting` con `target: "web"`, `public: "dist"`, rewrite `** → /index.html` (SPA) y cabeceras de caché (`index.html` sin caché, `assets/**` inmutables). `front/scripts/deploy.sh <project_id> <site_id>` valida argumentos y la CLI, ejecuta `pnpm build` con `VITE_APP_ENV` del entorno y luego `firebase target:apply hosting web <site_id> --project <id>` y `firebase deploy --only hosting:web --project <id> --non-interactive`. El `.firebaserc` que genera `target:apply` no se versiona. Así el contenido no queda acoplado al estado de Terraform.
*Alternativas:* `google_firebase_hosting_version`/`release` desde Terraform (acopla contenido e infraestructura); que `arch/` publique `front/dist` (acopla `arch` al build de `front`). Descartadas.

### D4. Tests con `terraform test` y proveedores simulados
Cada raíz/módulo (`bootstrap`, `modules/hosting`) tiene `tests/*.tftest.hcl` con `mock_provider` y `command = plan`, que comprueban nombres, etiquetas, versionado, acceso público, validaciones de variables (`expect_failures`) y salidas. No requieren credenciales. `envs/dev` se valida con `terraform init -backend=false && terraform validate`. El script de publicación de `front/` se comprueba con un test de Vitest que lo ejecuta con una CLI de Firebase falsa en un `PATH` controlado (caminos de error y caso feliz, sin desplegar nada) y con `shellcheck`.
*Alternativa:* Terratest (Go); descartada por añadir un lenguaje nuevo.

### D5. Valores reales fuera del repositorio
`arch/.gitignore` ignora `terraform.tfvars`, `backend.hcl`, `.terraform/`, estado y planes dentro de `arch/`. Se versionan `terraform.tfvars.example` y `backend.hcl.example` con `turnix-dev-example`. El `site_id` es global en Firebase: por defecto `turnix-dev-web`, sobrescribible en `tfvars` si está ocupado.

### D7. Importar Firebase si ya está activo
El proyecto de `dev` ya tiene Firebase activo (se creó desde la consola de Firebase, con site por defecto `<project_id>`), y crear `google_firebase_project` fallaría con "already exists". `envs/dev` declara un bloque `import { to = module.hosting.google_firebase_project.this, id = "projects/${var.project_id}" }` (Terraform ≥ 1.5): queda en el código, revisable en la PR y es idempotente (tras el primer apply no hace nada). El módulo `hosting` sigue siendo genérico; el import vive en el entorno. El site por defecto no se gestiona: Turnix usa su propio site `turnix-dev-web`.
*Alternativa:* `terraform import` manual antes del primer apply; descartada por ser un paso fácil de olvidar.

### D8. Esqueleto mínimo de `front/`
Solo lo necesario para una página publicable que cumpla `front/AGENTS.md` (definición de terminado: unit, e2e, axe, lint, typecheck, build). Dependencias y motivo:
- `react`, `react-dom` (18): stack fijado en `front/AGENTS.md`.
- `i18next`, `react-i18next`: textos en español fuera de los componentes desde el primer componente.
- `vite`, `@vitejs/plugin-react`, `typescript`: build y tipos (strict, `noUncheckedIndexedAccess`, `noImplicitOverride`).
- `tailwindcss` (+ integración con Vite): estilos previstos en el stack.
- `eslint` (+ `typescript-eslint`, plugins de React/hooks), `prettier`: calidad.
- `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`: tests unitarios (`@testing-library/dom` como dependencia par de `@testing-library/react`).
- `@types/node`: tipos para los ficheros de configuración y el test que ejecuta `scripts/deploy.sh`.
- `@playwright/test`, `@axe-core/playwright`: e2e y accesibilidad a 375 y 1280 px contra `vite preview`.
Fuera por ahora (llegarán con su funcionalidad): React Router, TanStack Query, SDK de Firebase, `openapi-typescript`/`openapi-fetch`, react-hook-form, zod, date-fns, MSW, Radix UI.
La configuración pública es `VITE_APP_ENV` (por defecto `local`), leída en un módulo `src/lib/config.ts`; se versiona `.env.example`.

### D9. Retirada de `arch/smoke/`
La página estática y su script sirvieron para validar la infraestructura. Mantenerlos crearía dos caminos de publicación hacia el mismo site (el último en publicar sobrescribe al otro). Se eliminan `arch/smoke/` y sus referencias (`arch/README.md`, `arch/AGENTS.md`, `arch/.gitignore`, guía de `docs/`).

### D6. Región y ubicación
Variable `region` (por defecto `europe-southwest1`) con `validation` contra una lista cerrada de regiones GCP en países de la UE (el prefijo `europe-` no basta: incluye Londres y Zúrich). Firebase Hosting es una CDN global; sirve solo contenido estático público sin datos de Servicios, compatible con la regla de datos en la UE.

### Dependencias nuevas (herramientas, no de aplicación)
- **Terraform ≥ 1.9**, **tflint** + ruleset `google`, **checkov**: ya previstos en `arch/AGENTS.md`.
- **Firebase CLI** (`firebase-tools`): necesaria para publicar el front en Hosting (D3).
- **shellcheck**: lint del script de publicación.
- **Node 22 + pnpm** (activado con `corepack enable pnpm`, sin sudo) y **navegadores de Playwright** (`pnpm exec playwright install chromium`).
- Dependencias npm de `front/`: ver D8.

## Risks / Trade-offs

- [`site_id` ya ocupado globalmente] → variable sobrescribible; el apply falla de forma explícita y se cambia el valor.
- [Pérdida del estado local del bootstrap] → recursos idempotentes; se puede re-importar con aprobación del humano. Documentado en la guía.
- [`google_firebase_project` requiere ADC con *quota project*] → la guía indica `gcloud auth application-default login` y `set-quota-project`; el provider usa `user_project_override = true`.
- [Herramientas no instaladas en local] → la tarea 1.1 las comprueba antes de empezar; si faltan, el agente se detiene y lo reporta.
- [Los navegadores de Playwright pueden necesitar librerías del sistema (requieren sudo)] → instalar solo Chromium; si faltan librerías, el agente se detiene y lo reporta.
- [pnpm no instalado] → `corepack enable pnpm`; la tarea 8.1 lo comprueba.
- [Proveedores simulados no detectan errores de API reales] → el `plan` real de `dev` (permitido) antes del apply cubre ese hueco.

## Migration Plan

1. Humano: `terraform apply` del bootstrap (estado local).
2. `envs/dev`: `init -backend-config=backend.hcl`, `plan` revisado, `apply` con aprobación explícita.
3. `front/scripts/deploy.sh <project_id> <site_id>` y comprobación de la URL (incluida una ruta profunda).
4. Vuelta atrás: `firebase hosting:disable` o `terraform destroy` de `envs/dev` (con aprobación). El bucket de estado no se destruye.
