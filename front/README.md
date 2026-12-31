# Turnix — front

Aplicación web de Turnix (SPA) servida desde Firebase Hosting. Por ahora es la base técnica: una página inicial con el nombre `Turnix`, el entorno en el que se ejecuta y el estado de la conexión con el API del back (`GET /api/v1/ping`), y una página «Página no encontrada» para cualquier otra ruta. Reglas de trabajo, capas, reglas no negociables y cómo se valida cada una en [`AGENTS.md`](AGENTS.md); la decisión de arquitectura en el [ADR 0004](../docs/adr/0004-arquitectura-front.md).

Stack actual: React 18 + TypeScript (strict) + Vite, React Router, TanStack Query, cliente de API generado desde el contrato (`openapi-typescript` + `openapi-fetch`), Tailwind CSS, react-i18next (español por defecto), ESLint + Prettier, Vitest + Testing Library + MSW, Playwright + axe.

## Estructura

```
src/
├── main.tsx        ← arranque
├── app/            ← router, providers, layout y página no encontrada
├── api/            ← cliente generado (schema.gen.ts), client.ts y hooks de TanStack Query
├── auth/           ← reservado para la autenticación (#28)
├── features/<x>/   ← una carpeta por funcionalidad (hoy: home/)
├── components/     ← UI reutilizable sin dominio
├── i18n/           ← textos en español y tipos de las claves
├── lib/            ← utilidades puras (config)
└── test/           ← renderWithProviders y servidor MSW
scripts/            ← deploy.sh, check-api.ts, check-bundle-size.ts
tests/e2e/          ← Playwright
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

Los tests unitarios no usan red: MSW intercepta las peticiones y cualquier petición sin simular hace fallar el test. El `pre-commit` del repositorio ejecuta `pnpm lint` y `pnpm typecheck` cuando el commit toca `front/` (requiere `pnpm` y `pnpm install` hecho).

`pnpm test:e2e` construye la app y la sirve con `vite preview` en `http://127.0.0.1:4173`; no apunta a ningún entorno real: las llamadas a `**/api/v1/ping` se interceptan con `page.route` de Playwright.

## Configuración

Solo variables públicas `VITE_*` (se incrustan en el bundle: nunca secretos). La plantilla es [`.env.example`](.env.example).

| Variable            | Valores                   | Por defecto             | Uso                                                                                                               |
| ------------------- | ------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `VITE_APP_ENV`      | `local`, `dev`, `prod`... | `local`                 | Entorno que muestra la página inicial. Se lee en `src/lib/config.ts`.                                             |
| `VITE_API_BASE_URL` | URL del back              | `http://localhost:8000` | URL base del API del back (se ignora la barra final). Se lee en `src/lib/config.ts` y la usa `src/api/client.ts`. |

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

## Publicar en `dev`

Requiere la infraestructura de `dev` aplicada (site de Firebase Hosting creado por Terraform); ver [`arch/README.md`](../arch/README.md) y la guía [`docs/guides/deploy-dev.md`](../docs/guides/deploy-dev.md).

```bash
# El site_id sale de: terraform -chdir=../arch/envs/dev output -raw site_id
# La URL del back sale de: terraform -chdir=../arch/envs/dev output -raw back_url
VITE_API_BASE_URL=<back_url> scripts/deploy.sh <project_id> <site_id> [app_env]
# Ejemplo con valores ficticios:
VITE_API_BASE_URL=https://turnix-dev-back-abc123-no.a.run.app scripts/deploy.sh turnix-dev-example turnix-dev-web
```

El script [`scripts/deploy.sh`](scripts/deploy.sh):

1. Comprueba los argumentos (sin `project_id` o `site_id` muestra el uso y sale con error), que `VITE_API_BASE_URL` esté definida en el entorno (si falta, sale con error sin construir ni publicar) y que `firebase` y `pnpm` estén instalados.
2. Ejecuta `pnpm build` con `VITE_APP_ENV=<app_env>` (por defecto `dev`) y `VITE_API_BASE_URL`. Si el build falla, no publica nada.
3. Asocia el target `web` de [`firebase.json`](firebase.json) al site: `firebase target:apply hosting web <site_id> --project <project_id>` (genera `.firebaserc`, que no se versiona).
4. Publica: `firebase deploy --only hosting:web --project <project_id> --non-interactive`.

`firebase.json` sirve `dist/`, reescribe cualquier ruta a `/index.html` (SPA) y fija las cabeceras de caché: `index.html` sin caché y `/assets/**` inmutables (llevan hash en el nombre).

Comprobación tras publicar:

```bash
curl -sf https://<site_id>.web.app | grep '<title>Turnix'
curl -sf -o /dev/null -w '%{http_code}\n' https://<site_id>.web.app/cualquier/ruta   # 200
```

Al abrir `https://<site_id>.web.app` debe aparecer «API: pong (versión …)» sin errores de CORS en la consola del navegador.
