import { QueryClient } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PING_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderHookWithProviders } from '@/test/renderWithProviders';
import { usePing } from './ping';

describe('usePing', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('pasa de cargando a éxito con la versión cuando el API responde pong', async () => {
    server.use(
      http.get(PING_URL, () => HttpResponse.json({ message: 'pong', version: '3f2c1ab' })),
    );

    const { result } = renderHookWithProviders(() => usePing());

    expect(result.current.isPending).toBe(true);
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual({ message: 'pong', version: '3f2c1ab' });
  });

  it('falla sin reintentar (una sola petición) cuando el API responde 500', async () => {
    let calls = 0;
    server.use(
      http.get(PING_URL, () => {
        calls += 1;
        return HttpResponse.json({ detail: 'error' }, { status: 500 });
      }),
    );

    // Un QueryClient con reintentos por defecto: el hook debe desactivarlos por su cuenta.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: 3, retryDelay: 0 } },
    });
    const { result } = renderHookWithProviders(() => usePing(), { queryClient });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(calls).toBe(1);
  });

  it('falla cuando el API responde 200 con un cuerpo inesperado', async () => {
    server.use(http.get(PING_URL, () => HttpResponse.json({ foo: 'bar' })));

    const { result } = renderHookWithProviders(() => usePing());

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
  });

  it('falla cuando la red no responde', async () => {
    server.use(http.get(PING_URL, () => HttpResponse.error()));

    const { result } = renderHookWithProviders(() => usePing());

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
  });

  it('llama a <VITE_API_BASE_URL>/api/v1/ping sin doble barra', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://turnix-dev-back.example.test/');
    const urls: string[] = [];
    server.use(
      http.get(PING_URL, ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json({ message: 'pong', version: 'v' });
      }),
    );

    const { result } = renderHookWithProviders(() => usePing());

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(urls).toEqual(['https://turnix-dev-back.example.test/api/v1/ping']);
  });

  it('cancela la petición cuando el componente se desmonta antes de la respuesta', async () => {
    let aborted = false;
    server.use(
      http.get(
        PING_URL,
        ({ request }) =>
          new Promise<Response>((resolve) => {
            request.signal.addEventListener('abort', () => {
              aborted = true;
              resolve(HttpResponse.error());
            });
          }),
      ),
    );

    const { unmount } = renderHookWithProviders(() => usePing());
    await waitFor(() => {
      expect(aborted).toBe(false);
    });
    unmount();

    await waitFor(() => {
      expect(aborted).toBe(true);
    });
  });
});
