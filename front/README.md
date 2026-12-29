# Turnix — front

Aplicación web de Turnix (SPA) servida desde Firebase Hosting. Por ahora es un esqueleto mínimo: una página inicial con el nombre `Turnix` y el entorno en el que se ejecuta. Reglas de trabajo y stack completo en [`AGENTS.md`](AGENTS.md).

Stack actual: React 18 + TypeScript (strict) + Vite, Tailwind CSS, react-i18next (español por defecto), Vitest + Testing Library, Playwright + axe.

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
pnpm lint        # ESLint (no-explicit-any en error)
pnpm typecheck   # tsc en modo strict
pnpm test        # Vitest: unitarios (src/**/*.test.ts[x]) y test del script de publicación
pnpm test:e2e    # Playwright contra `vite preview` (375 y 1280 px, con axe)
pnpm build       # build de producción en dist/
pnpm format      # Prettier
```

`pnpm test:e2e` construye la app y la sirve con `vite preview` en `http://127.0.0.1:4173`; no apunta a ningún entorno real.

## Configuración

Solo variables públicas `VITE_*` (se incrustan en el bundle: nunca secretos). La plantilla es [`.env.example`](.env.example).

| Variable       | Valores                   | Por defecto | Uso                                                                   |
| -------------- | ------------------------- | ----------- | --------------------------------------------------------------------- |
| `VITE_APP_ENV` | `local`, `dev`, `prod`... | `local`     | Entorno que muestra la página inicial. Se lee en `src/lib/config.ts`. |

## Publicar en `dev`

Requiere la infraestructura de `dev` aplicada (site de Firebase Hosting creado por Terraform); ver [`arch/README.md`](../arch/README.md) y la guía [`docs/guides/deploy-dev.md`](../docs/guides/deploy-dev.md).

```bash
# El site_id sale de: terraform -chdir=../arch/envs/dev output -raw site_id
scripts/deploy.sh <project_id> <site_id> [app_env]
# Ejemplo con valores ficticios:
scripts/deploy.sh turnix-dev-example turnix-dev-web
```

El script [`scripts/deploy.sh`](scripts/deploy.sh):

1. Comprueba los argumentos (sin `project_id` o `site_id` muestra el uso y sale con error) y que `firebase` y `pnpm` estén instalados.
2. Ejecuta `pnpm build` con `VITE_APP_ENV=<app_env>` (por defecto `dev`). Si el build falla, no publica nada.
3. Asocia el target `web` de [`firebase.json`](firebase.json) al site: `firebase target:apply hosting web <site_id> --project <project_id>` (genera `.firebaserc`, que no se versiona).
4. Publica: `firebase deploy --only hosting:web --project <project_id> --non-interactive`.

`firebase.json` sirve `dist/`, reescribe cualquier ruta a `/index.html` (SPA) y fija las cabeceras de caché: `index.html` sin caché y `/assets/**` inmutables (llevan hash en el nombre).

Comprobación tras publicar:

```bash
curl -sf https://<site_id>.web.app | grep '<title>Turnix'
curl -sf -o /dev/null -w '%{http_code}\n' https://<site_id>.web.app/cualquier/ruta   # 200
```
