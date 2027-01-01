import { QueryClient } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ME_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderHookWithProviders } from '@/test/renderWithProviders';
import { useMe } from './me';

const ANA = { name: 'Ana García', email: 'ana.garcia@example.com', is_super_admin: true };

/** `QueryClient` con reintentos: el hook decide cuándo no reintentar. */
function retryingQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: 3, retryDelay: 0 } } });
}

function countingMe(status: number, body: unknown = ANA): { calls: number } {
  const counter = { calls: 0 };
  server.use(
    http.get(ME_URL, () => {
      counter.calls += 1;
      return status === 200
        ? HttpResponse.json(body as Record<string, unknown>)
        : HttpResponse.json(
            { type: 'about:blank', title: 'error', status },
            { status, headers: { 'Content-Type': 'application/problem+json' } },
          );
    }),
  );
  return counter;
}

describe('useMe', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('pasa de cargando a éxito con name, email e is_super_admin cuando el back responde 200', async () => {
    countingMe(200);

    const { result } = renderHookWithProviders(() => useMe());

    expect(result.current.isPending).toBe(true);
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual(ANA);
  });

  it.each([401, 403])(
    'falla sin reintentar (una sola petición) cuando el back responde %i',
    async (status) => {
      const counter = countingMe(status);

      // Sin sesión: así solo se mide la política de reintentos y no la reacción de la sesión al 401.
      const { result } = renderHookWithProviders(() => useMe(), {
        queryClient: retryingQueryClient(),
        auth: { status: 'signedOut' },
      });

      await waitFor(() => {
        expect(result.current.isError).toBe(true);
      });
      expect(counter.calls).toBe(1);
    },
  );

  it('falla y reintenta según el QueryClient cuando el back responde 500', async () => {
    const counter = countingMe(500);

    const { result } = renderHookWithProviders(() => useMe(), {
      queryClient: retryingQueryClient(),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(counter.calls).toBe(4);
  });

  it('delega en la función de reintentos del QueryClient cuando el back responde 500', async () => {
    const counter = countingMe(500);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: (failureCount) => failureCount < 1, retryDelay: 0 } },
    });

    const { result } = renderHookWithProviders(() => useMe(), { queryClient });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(counter.calls).toBe(2);
  });

  it('falla en la primera petición cuando el QueryClient no reintenta y el back responde 500', async () => {
    const counter = countingMe(500);

    const { result } = renderHookWithProviders(() => useMe());

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(counter.calls).toBe(1);
  });

  it.each([
    ['sin name', { email: ANA.email, is_super_admin: false }],
    ['con is_super_admin no booleano', { ...ANA, is_super_admin: 'sí' }],
    ['que no es un objeto', null],
  ])('falla cuando el back responde 200 con un cuerpo %s', async (_case, body) => {
    server.use(http.get(ME_URL, () => HttpResponse.json(body)));

    const { result } = renderHookWithProviders(() => useMe());

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
  });

  it('falla cuando la red no responde', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.error()));

    const { result } = renderHookWithProviders(() => useMe());

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
  });

  it('llama a <VITE_API_BASE_URL>/api/v1/me', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://turnix-dev-back.example.test/');
    const urls: string[] = [];
    server.use(
      http.get(ME_URL, ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json(ANA);
      }),
    );

    const { result } = renderHookWithProviders(() => useMe());

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(urls).toEqual(['https://turnix-dev-back.example.test/api/v1/me']);
  });

  it('no hace la petición cuando enabled es false', async () => {
    const counter = countingMe(200);

    const { result } = renderHookWithProviders(() => useMe({ enabled: false }));

    // Se deja pasar un ciclo: si la query se lanzara, el handler ya se habría llamado.
    await waitFor(() => {
      expect(result.current.fetchStatus).toBe('idle');
    });
    expect(result.current.isPending).toBe(true);
    expect(counter.calls).toBe(0);
  });
});
