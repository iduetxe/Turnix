# Design

## Context

- El back (#27) verifica el ID token de Firebase y resuelve el usuario en su BD; `GET /api/v1/me` devuelve `MeResponse` (`name`, `email`, `is_super_admin`) o `401`/`403` con `application/problem+json`. El contrato ya está en `docs/contracts/openapi.yaml` y en `front/src/api/schema.gen.ts`: **no hay cambio de contrato**.
- arch (#26) configura Identity Platform con email/contraseña, sin registro público y con los dominios del site autorizados (`localhost` solo si se pide). No hay ninguna app web de Firebase registrada en Terraform ni variables de su configuración en `deploy-front.yml`.
- El front (ADR 0004) reserva `src/auth/`; la matriz de capas impone: `auth` → `api`, `auth`, `i18n`, `lib` (no `components`); `api` → solo `api` y `lib`; `features/X` → `api`, `auth`, `components`, `i18n`, `lib`; `app` → todo. Firebase solo se importa en `auth/` y `openapi-fetch` solo en `api/` (lint). Prohibidos `localStorage`/`sessionStorage`.
- Presupuesto de bundle: JS inicial ≤ 250 kB gzip (hoy ~89 kB).

## Goals / Non-Goals

**Goals:**
- Sesión con Firebase Auth aislada tras una interfaz propia para poder testear sin Firebase.
- Inyectar el ID token y la reacción a 401/403 en el cliente de API sin que `api/` dependa de `auth/`.
- Guarda de rutas como UX; el back sigue siendo la autoridad.

**Non-Goals:**
- Roles en el front (solo se muestra el nombre).
- Página propia de acción de Firebase (restablecer contraseña): se usa la de Firebase.
- Refresco manual del token o reintentos tras `401`.

## Decisions

### D1. Dependencia nueva: `firebase` (SDK web modular)
Se instala `firebase` y solo se importan `firebase/app` y `firebase/auth` (API modular, *tree-shakeable*: ~50–60 kB gzip con `getAuth`, `signInWithEmailAndPassword`, `sendPasswordResetEmail`, `onIdTokenChanged`, `signOut`, `connectAuthEmulator`). Es el SDK oficial del proveedor de identidad decidido en el ADR 0002 y gestiona la persistencia y el refresco del token, lo que evita guardar tokens a mano (prohibido por lint).
- *Alternativa:* llamar a la API REST de Identity Toolkit a mano. Descartada: habría que reimplementar refresco de tokens y persistencia, y guardar el refresh token nosotros (prohibido).
- *Alternativa:* FirebaseUI. Descartada: añade peso, estilos propios y opciones de registro que no queremos.
- No se añaden `react-hook-form` ni `zod`: dos formularios de uno o dos campos se resuelven con estado local y una función pura de validación de email en `lib/`.

### D2. `auth/` detrás de una interfaz `AuthGateway`
`src/auth/authGateway.ts` define el tipo `AuthGateway` (`subscribe(listener)` con el usuario o `null`, `signIn(email, password)`, `sendPasswordReset(email)`, `signOut()`, `getIdToken()`), y errores de dominio en una unión discriminada (`invalid-credentials` · `too-many-requests` · `network` · `user-disabled` · `unknown`). `src/auth/firebaseAuthGateway.ts` es el **único fichero que importa Firebase**: traduce los códigos `auth/*` a esa unión (`auth/invalid-credential`, `auth/wrong-password`, `auth/user-not-found` → `invalid-credentials`; en `sendPasswordReset`, `auth/user-not-found` se trata como éxito) y conecta con el emulador si hay `VITE_FIREBASE_AUTH_EMULATOR_URL`. Se prueba con `vi.mock('firebase/auth')`.
`AuthProvider` (en `auth/`) recibe el gateway por props (el real en `main`/`AppProviders`, un doble en tests) y expone `useSession()` con un estado discriminado: `{ status: 'loading' } | { status: 'signedOut', reason?: 'expired' } | { status: 'signedIn', forbidden: boolean }`.
- *Alternativa:* mockear `firebase/auth` en todos los tests. Descartada: acopla cada test de componente al SDK.

### D3. Token y 401/403 en el cliente de API por inyección
`api/` no puede importar `auth/`. `src/api/client.ts` añade un registro de módulo `configureApiAuth({ getIdToken, onUnauthorized, onForbidden })` y un middleware de `openapi-fetch` (`client.use`) que, si `getIdToken()` devuelve token, añade `Authorization: Bearer …`, y tras la respuesta llama a `onUnauthorized()` con `401` y a `onForbidden()` con `403`. `AuthProvider` registra esas funciones al montarse (y las retira al desmontarse): `onUnauthorized` → `signOut()` y estado `signedOut` con `reason: 'expired'`; `onForbidden` → `forbidden: true`. Así cualquier hook de `api/` presente o futuro hereda el comportamiento.
- *Alternativa:* pasar el token como parámetro de cada hook. Descartada: repetitivo y fácil de olvidar.

### D4. Hook `useMe` en `api/me.ts`
Como `usePing`: `queryKey: ['me']`, sin reintentos para `401`/`403` (el resto, según `createQueryClient`), valida que el cuerpo tiene `name`, `email` (strings) e `is_super_admin` (boolean) y si no, error. Solo se habilita con sesión (`enabled`). Al cerrar sesión se llama a `queryClient.clear()` para no mostrar datos de otro usuario.

### D5. Rutas y guarda
- Rutas públicas: `/login` y `/recuperar-contrasena` (español, como `/catalogo-ui`). El resto cuelga de una ruta de layout protegida `app/RequireSession.tsx` (en `app/` porque necesita pintar páginas de `features/`):
  - `loading` → indicador de carga accesible (`role="status"`, «Cargando…»).
  - `signedOut` → `<Navigate to="/login" replace state={{ from: location, reason }} />`.
  - `signedIn` + `forbidden` → `AccessDeniedPage`.
  - `signedIn` → `<Outlet />`.
- La ruta pedida viaja en el `state` del router (no en la query): no se puede manipular con un enlace externo, así que no hay *open redirect*. Al entrar se navega a `state.from` o a `/`. Con sesión, `/login` redirige a `/`.
- Las páginas `LoginPage`, `ForgotPasswordPage` y `AccessDeniedPage` viven en `src/features/auth/` (necesitan `components/`, que `auth/` no puede importar). Todas se pintan dentro del layout `App` (cabecera + un único `main`).

### D6. Cabecera
`AppHeader` mantiene el logo centrado (posición absoluta centrada o rejilla de tres columnas) y, con sesión y `useMe` en éxito, pinta a la derecha «Hola, <nombre>» (truncado con `title` en móvil) y un `Button` `variant="outline"` `size="sm"` «Cerrar sesión». En `pending` no pinta nombre; en error de `/me` la página muestra el aviso con «Reintentar» (`refetch`). Sin sesión no hay zona de usuario.

### D7. Configuración
`src/lib/config.ts` añade `getFirebaseConfig()` que devuelve una unión discriminada `{ status: 'ok', apiKey, authDomain, projectId, emulatorUrl? } | { status: 'missing', missing: string[] }`. Con `VITE_FIREBASE_AUTH_EMULATOR_URL` definida y el resto vacío usa valores de demostración (`projectId: 'demo-turnix'`, `apiKey: 'demo-api-key'`, `authDomain: 'localhost'`), que el emulador acepta. Con `missing`, `AppProviders` pinta un aviso en español («La aplicación no está configurada…») en lugar de arrancar Firebase. El back local verifica tokens del emulador con `FIREBASE_AUTH_EMULATOR_HOST` (soporte nativo de `firebase-admin`), lo que se documenta en el README del front.

### D8. Persistencia de la sesión
Persistencia por defecto del SDK (`browserLocalPersistence`, IndexedDB), gestionada por Firebase: la sesión sobrevive a recargas y al cerrar la pestaña. El código propio no toca el almacenamiento del navegador.

### D9. Recuperación de contraseña
`sendPasswordResetEmail(auth, email, { url: <origin>/login })`: el enlace lleva a la página de acción por defecto de Firebase y, al terminar, ofrece volver a `/login` del site (dominio ya autorizado). La confirmación es la misma exista o no la cuenta (`auth/user-not-found` se trata como éxito; con la protección de enumeración de Identity Platform ni siquiera se devuelve).

### D10. Tests
- **Unitarios:** `renderWithProviders` gana la opción `auth` (`{ status: 'signedIn', token, … } | { status: 'signedOut' } | { status: 'loading' }`) que monta `AuthProvider` con un `FakeAuthGateway` de `src/test/`; MSW comprueba la cabecera `Authorization` y simula `401`/`403`/`500` de `/api/v1/me`. Handler por defecto de `/api/v1/me` en `src/test/msw/handlers.ts` tipado con el contrato.
- **E2E:** `tests/e2e/support/auth.ts` con `mockFirebaseAuth(page, { users })` que intercepta con `page.route` `https://identitytoolkit.googleapis.com/**` (`accounts:signInWithPassword`, `accounts:lookup`, `accounts:sendOobCode`) y `https://securetoken.googleapis.com/**` devolviendo un ID token JWT ficticio (sin firma válida, con `exp` futuro: el SDK no verifica la firma), `mockMe(page, …)` para el back y `signIn(page)`. El `webServer` de Playwright construye con `VITE_FIREBASE_*` ficticios. Una ruta comodín final para esos dominios y para la URL del back hace **fallar** el test ante peticiones no simuladas. Los e2e de `home` y `ui-catalog` inician sesión con `signIn` antes de visitar.
- *Alternativa:* emulador de Firebase Auth en CI. Descartada por decisión del humano (más lento y `firebase-tools` en CI).

### D11. arch: app web de Firebase
En `arch/modules/hosting/` (ya posee `google_firebase_project`): `google_firebase_web_app` (`display_name = var.site_id`, `deletion_policy = "ABANDON"` para no borrar la app ni invalidar su API key si se destruye el recurso por error) y `data "google_firebase_web_app_config"`; salidas `web_app_id`, `firebase_api_key` (`sensitive = true`) y `firebase_auth_domain`. `envs/dev` reexpone `firebase_api_key` y `firebase_auth_domain` con la descripción de la variable de GitHub correspondiente. El humano las copia al entorno `dev` de GitHub con `terraform output -raw`. La API key web de Firebase es un identificador público (va en el bundle); se marca `sensitive` solo para no imprimirla en planes y registros, y se guarda como *variable* (no secreto) de GitHub.
`deploy-front.yml` añade `FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN` a la comprobación de variables previa a la autenticación y pasa `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` y `VITE_FIREBASE_PROJECT_ID=$GCP_PROJECT_ID` al paso de publicación. `front/scripts/deploy.sh` comprueba esas tres variables antes de construir.

### D12. Arranque local en un comando (`arch/scripts/dev-local.sh`)
Para la prueba manual (tarea 4.2) y el desarrollo diario, un script de la raíz de herramientas del repo (como `create-release.sh`, propiedad de `arch/`) levanta Postgres, migraciones, emulador de Firebase Auth, superadministrador local, back y front. Decisiones:
- **Postgres propio en el puerto 5434** (`turnix-local-db`, configurable), no el `db` de `back/docker-compose.yml`, que fija el 5432 y choca con otros Postgres locales habituales.
- **Configuración del emulador generada** en el directorio de estado (`${XDG_STATE_HOME:-$HOME/.local/state}/turnix-local`, fuera del repo, sin tocar `.gitignore`), con `--import`/`--export-on-exit` para que las cuentas y contraseñas sobrevivan entre arranques.
- **Superadministrador idempotente**: solo se llama a `create-superadmin` si `admin@example.com` falta en la BD o en el emulador. No se versiona ninguna contraseña: o se usa el enlace que imprime el comando o se pasa `TURNIX_LOCAL_ADMIN_PASSWORD` al arrancar.
- Proceso padre con `trap` que, con Ctrl+C, para back, front y emulador (este con SIGINT para que exporte) y el contenedor de la BD.
- *Alternativa:* `docker compose` con todos los servicios. Descartada: el emulador y los servidores de desarrollo con recarga en caliente son más cómodos y rápidos en el host, y no hay imagen oficial del emulador.

## Risks / Trade-offs

- [El bundle crece ~60 kB gzip por Firebase] → sigue muy por debajo de 250 kB; `pnpm build` lo comprueba.
- [Los e2e simulan la API REST de Firebase, que puede cambiar entre versiones del SDK] → la versión de `firebase` queda fijada en el lockfile; los mocks están en un único helper y la ruta comodín hace fallar el test si aparece una llamada nueva.
- [Un `403` de un endpoint futuro de rol insuficiente mostrará la pantalla global de acceso no autorizado] → aceptable hoy (solo existe `/me`); la issue de servicios podrá refinarlo por vista.
- [Clock skew o token revocado → `401` y cierre de sesión] → el usuario vuelve a entrar y regresa a su ruta; sin reintento automático para no ocultar errores.
- [El front de dev no puede iniciar sesión hasta que el humano aplique `envs/dev` y añada las variables] → el job de despliegue falla antes de autenticarse indicando la variable que falta; los pasos se documentan en `docs/guides/deploy-dev.md`.

## Migration Plan

1. Merge de la PR (front, arch, docs).
2. El humano ejecuta `terraform plan`/`apply` de `arch/envs/dev` (crea la app web) y añade `FIREBASE_API_KEY` y `FIREBASE_AUTH_DOMAIN` al entorno `dev` de GitHub con los valores de `terraform output`.
3. El siguiente push a `main` publica el front con login.
Rollback: revertir la PR; la app web de Firebase puede quedarse (no tiene coste ni efecto).
