import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PING_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { configureApiAuth, createApiClient } from './client';

/** Registra las cabeceras `Authorization` que recibe `GET /api/v1/ping` y responde con `status`. */
function capturePing(status = 200): (string | null)[] {
  const authorizations: (string | null)[] = [];
  server.use(
    http.get(PING_URL, ({ request }) => {
      authorizations.push(request.headers.get('Authorization'));
      return status === 200
        ? HttpResponse.json({ message: 'pong', version: 'test' })
        : HttpResponse.json({ title: 'error', status }, { status });
    }),
  );
  return authorizations;
}

function fakeAuth(token: string | null) {
  return {
    getIdToken: vi.fn(() => Promise.resolve(token)),
    onUnauthorized: vi.fn(),
    onForbidden: vi.fn(),
  };
}

describe('createApiClient', () => {
  afterEach(() => {
    configureApiAuth(null);
  });

  it('añade Authorization: Bearer con el token cuando hay sesión', async () => {
    const authorizations = capturePing();
    configureApiAuth(fakeAuth('token-de-prueba'));

    await createApiClient().GET('/api/v1/ping');

    expect(authorizations).toEqual(['Bearer token-de-prueba']);
  });

  it('no añade Authorization cuando getIdToken devuelve null (sin sesión)', async () => {
    const authorizations = capturePing();
    configureApiAuth(fakeAuth(null));

    await createApiClient().GET('/api/v1/ping');

    expect(authorizations).toEqual([null]);
  });

  it('no añade Authorization cuando no hay configuración de sesión', async () => {
    const authorizations = capturePing();

    await createApiClient().GET('/api/v1/ping');

    expect(authorizations).toEqual([null]);
  });

  it('llama a onUnauthorized una vez y no a onForbidden cuando el back responde 401', async () => {
    capturePing(401);
    const auth = fakeAuth('token-de-prueba');
    configureApiAuth(auth);

    await createApiClient().GET('/api/v1/ping');

    expect(auth.onUnauthorized).toHaveBeenCalledTimes(1);
    expect(auth.onForbidden).not.toHaveBeenCalled();
  });

  it('llama a onForbidden y no a onUnauthorized cuando el back responde 403', async () => {
    capturePing(403);
    const auth = fakeAuth('token-de-prueba');
    configureApiAuth(auth);

    await createApiClient().GET('/api/v1/ping');

    expect(auth.onForbidden).toHaveBeenCalledTimes(1);
    expect(auth.onUnauthorized).not.toHaveBeenCalled();
  });

  it.each([200, 500])('no llama a ninguno cuando el back responde %i', async (status) => {
    capturePing(status);
    const auth = fakeAuth('token-de-prueba');
    configureApiAuth(auth);

    await createApiClient().GET('/api/v1/ping');

    expect(auth.onUnauthorized).not.toHaveBeenCalled();
    expect(auth.onForbidden).not.toHaveBeenCalled();
  });

  it('deja de añadir el token cuando se retira la configuración con null', async () => {
    const authorizations = capturePing();
    configureApiAuth(fakeAuth('token-de-prueba'));
    configureApiAuth(null);

    await createApiClient().GET('/api/v1/ping');

    expect(authorizations).toEqual([null]);
  });

  it('deja de añadir el token cuando se llama a la función de limpieza', async () => {
    const authorizations = capturePing();
    const unregister = configureApiAuth(fakeAuth('token-de-prueba'));
    unregister();

    await createApiClient().GET('/api/v1/ping');

    expect(authorizations).toEqual([null]);
  });

  it('mantiene la configuración nueva cuando se limpia una anterior ya sustituida', async () => {
    const authorizations = capturePing();
    const unregisterOld = configureApiAuth(fakeAuth('token-viejo'));
    configureApiAuth(fakeAuth('token-nuevo'));
    unregisterOld();

    await createApiClient().GET('/api/v1/ping');

    expect(authorizations).toEqual(['Bearer token-nuevo']);
  });
});
