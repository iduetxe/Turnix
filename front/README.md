# Turnix — front

Aplicación web de Turnix (SPA) servida desde Firebase Hosting. Hoy incluye el acceso con Firebase Auth (inicio de sesión con email y contraseña, sin registro, recuperación de contraseña y cierre de sesión), todas las vistas protegidas, el saludo «Hola, <nombre>» en la cabecera con los datos de `GET /api/v1/me`, una página inicial con el entorno y el estado de la conexión con el API (`GET /api/v1/ping`), y una página «Página no encontrada» para cualquier otra ruta. Reglas de trabajo, capas, reglas no negociables y cómo se valida cada una en [`AGENTS.md`](AGENTS.md); la decisión de arquitectura en el [ADR 0004](../docs/adr/0004-arquitectura-front.md).

Stack actual: React 18 + TypeScript (strict) + Vite, React Router, TanStack Query, Firebase Auth (SDK web modular), cliente de API generado desde el contrato (`openapi-typescript` + `openapi-fetch`), Tailwind CSS, react-i18next (español por defecto), ESLint + Prettier, Vitest + Testing Library + MSW, Playwright + axe.

## Estructura

```
src/
├── main.tsx        ← arranque
├── app/            ← router, providers, guarda de rutas (RequireSession), layout y página no encontrada
├── api/            ← cliente generado (schema.gen.ts), client.ts (ID token y 401/403) y hooks (usePing, useMe)
├── auth/           ← sesión: AuthGateway, adaptador de Firebase (único que importa Firebase), AuthProvider/useSession
├── features/<x>/   ← una carpeta por funcionalidad (hoy: auth/ con las pantallas de acceso, home/, ui-catalog/)
├── components/     ← UI reutilizable sin dominio
├── i18n/           ← textos en español y tipos de las claves
├── lib/            ← utilidades puras (config, email)
└── test/           ← renderWithProviders, FakeAuthGateway y servidor MSW
scripts/            ← deploy.sh, check-api.ts, check-bundle-size.ts
tests/e2e/          ← Playwright (support/auth.ts simula Firebase Auth y el back)
tests/lint/         ← tests de las reglas de ESLint
```

## Requisitos

- **Node 22** (p. ej. con `nvm install 22 && nvm use 22`).
- **pnpm**, activado con Corepack (sin sudo): `corepack enable pnpm`. La versión queda fijada en el campo `packageManager` de `package.json`.
- **Chromium de Playwright** para los e2e: `pnpm exec playwright install chromium`.
- Solo para publicar: **Firebase CLI** (`npm install -g firebase-tools`) con sesión iniciada (`firebase login`).

## Desarrollo

```bash
pnpm install
cp .env.example .env.local   # opcional: configuración local (no se versiona)
pnpm dev                     # servidor de desarrollo en http://localhost:5173
```

## Verificación

```bash
pnpm lint          # ESLint (capas, construcciones prohibidas, i18n…) + prettier --check + pnpm check:api
pnpm typecheck     # tsc en modo strict (incluye las claves de i18n)
pnpm test          # Vitest con cobertura ≥ 80 %: unitarios (src/), reglas de lint (tests/lint/) y scripts/
pnpm test:e2e      # Playwright contra `vite preview` (375 y 1280 px, con axe)
pnpm build         # build de producción en dist/ + presupuesto: JS inicial ≤ 250 kB gzip
pnpm format        # Prettier --write
pnpm generate:api  # regenera src/api/schema.gen.ts desde ../docs/contracts/openapi.yaml
pnpm check:api     # comprueba que el cliente generado está al día (parte de pnpm lint)
```

**Cuando cambie [`docs/contracts/openapi.yaml`](../docs/contracts/openapi.yaml)** hay que ejecutar `pnpm generate:api` y versionar `src/api/schema.gen.ts`; si no, `pnpm lint` falla. El cliente generado no se edita a mano.

Los tests unitarios no usan red ni Firebase: MSW intercepta las peticiones (cualquier petición sin simular hace fallar el test) y la sesión la da un doble de Firebase (`src/test/FakeAuthGateway.ts`). El `pre-commit` del repositorio ejecuta `pnpm lint` y `pnpm typecheck` cuando el commit toca `front/` (requiere `pnpm` y `pnpm install` hecho).

`pnpm test:e2e` construye la app con una configuración de Firebase ficticia y la sirve con `vite preview` en `http://127.0.0.1:4173`; no apunta a ningún entorno real: la API REST de Firebase Auth (`identitytoolkit.googleapis.com`, `securetoken.googleapis.com`) y el back (`/api/v1/ping`, `/api/v1/me`) se simulan con `page.route` en [`tests/e2e/support/auth.ts`](tests/e2e/support/auth.ts), y una petición no simulada a esos dominios hace fallar el test.

## Configuración

Solo variables públicas `VITE_*` (se incrustan en el bundle: nunca secretos). La plantilla es [`.env.example`](.env.example).

| Variable                          | Valores                                     | Por defecto             | Uso                                                                                                                                                                             |
| --------------------------------- | ------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_APP_ENV`                    | `local`, `dev`, `prod`...                   | `local`                 | Entorno que muestra la página inicial. Se lee en `src/lib/config.ts`.                                                                                                           |
| `VITE_API_BASE_URL`               | URL del back                                | `http://localhost:8000` | URL base del API del back (se ignora la barra final). Se lee en `src/lib/config.ts` y la usa `src/api/client.ts`.                                                               |
| `VITE_FIREBASE_API_KEY`           | API key web de Firebase                     | —                       | Configuración web de Firebase Auth (valor público). En `dev`: `terraform -chdir=../arch/envs/dev output -raw firebase_api_key`.                                                 |
| `VITE_FIREBASE_AUTH_DOMAIN`       | p. ej. `turnix-dev-example.firebaseapp.com` | —                       | Dominio de Firebase Auth. En `dev`: `terraform -chdir=../arch/envs/dev output -raw firebase_auth_domain`.                                                                       |
| `VITE_FIREBASE_PROJECT_ID`        | ID del proyecto                             | —                       | Proyecto de Firebase/GCP.                                                                                                                                                       |
| `VITE_FIREBASE_AUTH_EMULATOR_URL` | p. ej. `http://127.0.0.1:9099`              | —                       | Solo en local: inicia sesión contra el emulador de Firebase Auth. Si se define, las tres anteriores pueden quedar vacías (se usan `demo-api-key`, `localhost` y `demo-turnix`). |

Sin `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` o `VITE_FIREBASE_PROJECT_ID` (y sin emulador), la aplicación muestra «La aplicación no está configurada» en lugar de arrancar.

## Ejecución en local contra el back

La página inicial llama a `GET /api/v1/ping` (contrato en [`docs/contracts/README.md`](../docs/contracts/README.md)) y muestra «Comprobando conexión con el API…», «API: pong (versión …)» o «No se pudo conectar con el API». Sin configurar nada, el front apunta a `http://localhost:8000`, y el back ya admite por CORS el origen `http://localhost:5173`. Detalles del back en [`back/README.md`](../back/README.md).

**Back en proceso:**

```bash
# Terminal 1 (back, puerto 8000)
cd back && uv run fastapi dev src/turnix_back/main.py
# Terminal 2 (front, puerto 5173)
cd front && pnpm dev
```

**Back en contenedor (la misma imagen que se publica en Cloud Run):**

```bash
docker build -t turnix-back back/
docker run --rm -p 8000:8080 turnix-back
# En otra terminal: el front sigue apuntando a http://localhost:8000
cd front && pnpm dev
```

Para apuntar a otro back, define `VITE_API_BASE_URL` en `.env.local` o al arrancar: `VITE_API_BASE_URL=https://<url-del-back> pnpm dev`.

### Inicio de sesión en local con el emulador de Firebase Auth

Todas las vistas exigen sesión. En local se usa el emulador de Firebase Auth (requiere la Firebase CLI) con el proyecto de demostración `demo-turnix`, que el emulador acepta sin credenciales. Detalle completo en la guía [`docs/guides/local-dev.md`](../docs/guides/local-dev.md).

**Opción recomendada: todo en un comando** (desde la raíz del repo):

```bash
arch/scripts/dev-local.sh
```

Levanta Postgres (puerto 5434) con las migraciones aplicadas, el emulador de Firebase Auth (puerto 9099; interfaz en http://127.0.0.1:4000), el superadministrador local `admin@example.com` si no existe, el back (http://localhost:8000) y el front (http://localhost:5173). Con Ctrl+C lo para todo.

**Alternativa manual.** `front/firebase.json` solo configura Hosting, así que el emulador se lanza con una configuración propia generada fuera del repo:

```bash
# Terminal 1: emulador de Firebase Auth (puerto 9099; interfaz en http://127.0.0.1:4000)
mkdir -p /tmp/turnix-emulator && cd /tmp/turnix-emulator
echo '{"emulators":{"auth":{"host":"127.0.0.1","port":9099},"ui":{"enabled":true,"port":4000}}}' > firebase.json
firebase emulators:start --only auth --project demo-turnix
# Terminal 2: back contra un Postgres con migraciones (uv run alembic upgrade head) y los tokens del emulador
cd back && DATABASE_URL=<url-de-postgres> FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
  GOOGLE_CLOUD_PROJECT=demo-turnix uv run fastapi dev src/turnix_back/main.py
# Terminal 3: front contra el emulador
cd front && VITE_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099 pnpm dev
```

La cuenta tiene que existir en el emulador y en la base de datos del back; si solo existe en Firebase, el back responde `403` y el front muestra «Acceso no autorizado». En la alternativa manual, el primer superadministrador se crea con la guía [`docs/guides/first-superadmin.md`](../docs/guides/first-superadmin.md).

## Publicar en `dev`

Requiere la infraestructura de `dev` aplicada (site de Firebase Hosting creado por Terraform); ver [`arch/README.md`](../arch/README.md) y la guía [`docs/guides/deploy-dev.md`](../docs/guides/deploy-dev.md).

```bash
# El site_id sale de: terraform -chdir=../arch/envs/dev output -raw site_id
# La URL del back sale de: terraform -chdir=../arch/envs/dev output -raw back_url
# La configuración web de Firebase sale de: terraform -chdir=../arch/envs/dev output -raw firebase_api_key / firebase_auth_domain
VITE_API_BASE_URL=<back_url> VITE_FIREBASE_API_KEY=<api_key> \
  VITE_FIREBASE_AUTH_DOMAIN=<auth_domain> VITE_FIREBASE_PROJECT_ID=<project_id> \
  scripts/deploy.sh <project_id> <site_id> [app_env]
# Ejemplo con valores ficticios:
VITE_API_BASE_URL=https://turnix-dev-back-abc123-no.a.run.app \
  VITE_FIREBASE_API_KEY=clave-web-ficticia \
  VITE_FIREBASE_AUTH_DOMAIN=turnix-dev-example.firebaseapp.com \
  VITE_FIREBASE_PROJECT_ID=turnix-dev-example \
  scripts/deploy.sh turnix-dev-example turnix-dev-web
```

El script [`scripts/deploy.sh`](scripts/deploy.sh):

1. Comprueba los argumentos (sin `project_id` o `site_id` muestra el uso y sale con error), que `VITE_API_BASE_URL`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` y `VITE_FIREBASE_PROJECT_ID` estén definidas en el entorno (si falta alguna, sale con error nombrándola, sin construir ni publicar) y que `firebase` y `pnpm` estén instalados.
2. Ejecuta `pnpm build` con `VITE_APP_ENV=<app_env>` (por defecto `dev`), `VITE_API_BASE_URL` y las tres `VITE_FIREBASE_*`. Si el build falla, no publica nada.
3. Asocia el target `web` de [`firebase.json`](firebase.json) al site: `firebase target:apply hosting web <site_id> --project <project_id>` (genera `.firebaserc`, que no se versiona).
4. Publica: `firebase deploy --only hosting:web --project <project_id> --non-interactive`.

`firebase.json` sirve `dist/`, reescribe cualquier ruta a `/index.html` (SPA) y fija las cabeceras de caché: `index.html` sin caché y `/assets/**` inmutables (llevan hash en el nombre).

Comprobación tras publicar:

```bash
curl -sf https://<site_id>.web.app | grep '<title>Turnix'
curl -sf -o /dev/null -w '%{http_code}\n' https://<site_id>.web.app/cualquier/ruta   # 200
```

Al abrir `https://<site_id>.web.app` debe aparecer el inicio de sesión; tras entrar, «Hola, <nombre>» en la cabecera y «API: pong (versión …)» sin errores de CORS en la consola del navegador.
