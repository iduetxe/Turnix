import { test as base, expect, type Page, type Route } from '@playwright/test';

/**
 * Simulación de Firebase Auth y del back para los e2e (design D10). Nunca se llama a Firebase ni
 * a un entorno real: una ruta comodín registra cualquier petición no simulada a dominios de Google
 * o al back y el `test` de este módulo falla al terminar si ha habido alguna.
 */

/** Cuenta ficticia de Firebase Auth. */
export type MockUser = { email: string; password: string; localId: string };

export const ANA: MockUser = {
  email: 'ana.garcia@example.com',
  password: 'secreto-de-prueba',
  localId: 'uid-ana-garcia',
};

export const ANA_ME = { name: 'Ana García', email: ANA.email, is_super_admin: true };

/** Proyecto ficticio con el que el `webServer` de Playwright construye la aplicación. */
export const E2E_FIREBASE_PROJECT_ID = 'turnix-e2e';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

/** Dominios de Google/Firebase y la URL del back que usa el build de los e2e. */
const GUARDED_URLS =
  /^https?:\/\/(([a-z0-9-]+\.)*(googleapis|google|gstatic|firebaseapp|firebaseio|web\.app)\.com\/|localhost:8000\/)/;

const IDENTITY_TOOLKIT = 'https://identitytoolkit.googleapis.com/**';
const SECURE_TOKEN = 'https://securetoken.googleapis.com/**';

function base64Url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** ID token JWT ficticio (firma no válida, `exp` futuro): el SDK no verifica la firma. */
export function fakeIdToken(user: MockUser): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url({ alg: 'RS256', kid: 'clave-ficticia', typ: 'JWT' });
  const payload = base64Url({
    iss: `https://securetoken.google.com/${E2E_FIREBASE_PROJECT_ID}`,
    aud: E2E_FIREBASE_PROJECT_ID,
    auth_time: now,
    user_id: user.localId,
    sub: user.localId,
    iat: now,
    exp: now + 3600,
    email: user.email,
    email_verified: true,
    firebase: { identities: { email: [user.email] }, sign_in_provider: 'password' },
  });
  return `${header}.${payload}.firma-ficticia`;
}

async function fulfillJson(route: Route, status: number, body: unknown): Promise<void> {
  await route.fulfill({
    status,
    headers: CORS_HEADERS,
    contentType: 'application/json',
    json: body,
  });
}

/** Responde al preflight CORS; devuelve `true` si lo era. */
async function handlePreflight(route: Route): Promise<boolean> {
  if (route.request().method() !== 'OPTIONS') {
    return false;
  }
  await route.fulfill({ status: 204, headers: CORS_HEADERS });
  return true;
}

function firebaseError(message: string) {
  return {
    error: { code: 400, message, errors: [{ message, domain: 'global', reason: 'invalid' }] },
  };
}

/** Estado de la simulación de Firebase Auth: operaciones llamadas (`accounts:signInWithPassword`…). */
export type FirebaseMock = { calls: string[] };

/**
 * Simula la API REST de Firebase Auth que usa el SDK: `accounts:signInWithPassword`,
 * `accounts:lookup`, `accounts:sendOobCode` y el refresco de `securetoken`. Cualquier otra
 * operación (p. ej. `accounts:signUp`) cae en la ruta comodín y hace fallar el test.
 */
export async function mockFirebaseAuth(
  page: Page,
  { users = [ANA] }: { users?: MockUser[] } = {},
): Promise<FirebaseMock> {
  const mock: FirebaseMock = { calls: [] };
  const byLocalId = new Map(users.map((user) => [user.localId, user]));

  await page.route(IDENTITY_TOOLKIT, async (route) => {
    if (await handlePreflight(route)) {
      return;
    }
    const operation = new URL(route.request().url()).pathname.replace(/^\/v\d\//, '');
    mock.calls.push(operation);
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;

    switch (operation) {
      case 'accounts:signInWithPassword': {
        const user = users.find((u) => u.email === body.email && u.password === body.password);
        if (user === undefined) {
          await fulfillJson(route, 400, firebaseError('INVALID_LOGIN_CREDENTIALS'));
          return;
        }
        await fulfillJson(route, 200, {
          kind: 'identitytoolkit#VerifyPasswordResponse',
          localId: user.localId,
          email: user.email,
          displayName: '',
          idToken: fakeIdToken(user),
          registered: true,
          refreshToken: `refresh-${user.localId}`,
          expiresIn: '3600',
        });
        return;
      }
      case 'accounts:lookup': {
        const token = typeof body.idToken === 'string' ? body.idToken : '';
        const payload = JSON.parse(
          Buffer.from(token.split('.')[1] ?? '', 'base64url').toString() || '{}',
        ) as { user_id?: string };
        const user = byLocalId.get(payload.user_id ?? '');
        if (user === undefined) {
          await fulfillJson(route, 400, firebaseError('INVALID_ID_TOKEN'));
          return;
        }
        await fulfillJson(route, 200, {
          kind: 'identitytoolkit#GetAccountInfoResponse',
          users: [
            {
              localId: user.localId,
              email: user.email,
              emailVerified: true,
              providerUserInfo: [
                {
                  providerId: 'password',
                  email: user.email,
                  federatedId: user.email,
                  rawId: user.email,
                },
              ],
              validSince: '1767225600',
              lastLoginAt: '1767225600000',
              createdAt: '1767225600000',
            },
          ],
        });
        return;
      }
      case 'accounts:sendOobCode':
        // Misma respuesta exista o no la cuenta (protección de enumeración de Identity Platform).
        await fulfillJson(route, 200, {
          kind: 'identitytoolkit#GetOobConfirmationCodeResponse',
          email: body.email,
        });
        return;
      default:
        await route.fallback();
    }
  });

  await page.route(SECURE_TOKEN, async (route) => {
    if (await handlePreflight(route)) {
      return;
    }
    mock.calls.push('token');
    const params = new URLSearchParams(route.request().postData() ?? '');
    const user = users.find((u) => `refresh-${u.localId}` === params.get('refresh_token'));
    if (user === undefined) {
      await route.fallback();
      return;
    }
    await fulfillJson(route, 200, {
      access_token: fakeIdToken(user),
      expires_in: '3600',
      token_type: 'Bearer',
      refresh_token: `refresh-${user.localId}`,
      id_token: fakeIdToken(user),
      user_id: user.localId,
      project_id: E2E_FIREBASE_PROJECT_ID,
    });
  });

  return mock;
}

/** Simula `GET /api/v1/me` del back. Devuelve las cabeceras `Authorization` recibidas. */
export async function mockMe(page: Page, status: number, body: unknown): Promise<string[]> {
  const authorizations: string[] = [];
  await page.unroute('**/api/v1/me');
  await page.route('**/api/v1/me', async (route) => {
    if (await handlePreflight(route)) {
      return;
    }
    authorizations.push(route.request().headers().authorization ?? '');
    await route.fulfill({
      status,
      headers: CORS_HEADERS,
      contentType: status === 200 ? 'application/json' : 'application/problem+json',
      json: body,
    });
  });
  return authorizations;
}

/** Simula `GET /api/v1/ping` del back. */
export async function mockPing(page: Page, status: number, body: unknown): Promise<void> {
  await page.unroute('**/api/v1/ping');
  await page.route('**/api/v1/ping', async (route) => {
    if (await handlePreflight(route)) {
      return;
    }
    await fulfillJson(route, status, body);
  });
}

/** Inicia sesión desde `/login` y espera a salir de la pantalla de acceso. */
export async function signIn(
  page: Page,
  email = ANA.email,
  password = ANA.password,
): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Accede a Turnix' })).toBeHidden();
}

/**
 * `test` de Playwright con la ruta comodín: se registra antes que cualquier simulación (Playwright
 * prueba primero las rutas registradas después) y, al terminar, falla si hubo peticiones no
 * simuladas a Firebase Auth o al back.
 */
export const test = base.extend<{ unmockedRequests: string[] }>({
  unmockedRequests: [
    async ({ page }, use) => {
      const unmocked: string[] = [];
      await page.route(GUARDED_URLS, async (route) => {
        unmocked.push(`${route.request().method()} ${route.request().url()}`);
        await route.abort('blockedbyclient');
      });
      await use(unmocked);
      expect(unmocked, 'Peticiones no simuladas a Firebase Auth o al back').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
