import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderHookWithProviders } from '@/test/renderWithProviders';
import { useMyServices } from './services';

const EXAMPLE_SERVICES = [
  { id: '00000000-0000-4000-8000-000000000001', name: 'Servicio de ejemplo' },
];

describe('useMyServices', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('pasa de pending a success con el servicio de ejemplo como único servicio', async () => {
    const { result } = renderHookWithProviders(() => useMyServices());

    expect(result.current.status).toBe('pending');
    expect(result.current.data).toBeUndefined();
    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });
    expect(result.current.data).toEqual(EXAMPLE_SERVICES);
  });

  it('no hace ninguna petición de red cuando resuelve la lista', async () => {
    let handled = 0;
    server.use(
      http.all('*', () => {
        handled += 1;
        return HttpResponse.json({});
      }),
    );
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const { result } = renderHookWithProviders(() => useMyServices());
    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });

    expect(handled).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('se queda sin datos cuando enabled es false', async () => {
    const { result, queryClient } = renderHookWithProviders(() =>
      useMyServices({ enabled: false }),
    );

    // Deja pasar cualquier trabajo pendiente: una query desactivada no llega a pedirse.
    await queryClient.cancelQueries();
    await waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });

    expect(result.current.status).toBe('pending');
    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.data).toBeUndefined();
  });

  it('vuelve a resolver la lista cuando se vacía el QueryClient', async () => {
    const { result, queryClient, rerender } = renderHookWithProviders(() => useMyServices());
    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });

    queryClient.clear();
    rerender();

    await waitFor(() => {
      expect(queryClient.getQueryData(['services'])).toEqual(EXAMPLE_SERVICES);
    });
    await waitFor(() => {
      expect(result.current.data).toEqual(EXAMPLE_SERVICES);
    });
  });

  it('entrega una lista nueva en cada resolución para que nadie modifique la fuente', async () => {
    const first = renderHookWithProviders(() => useMyServices());
    await waitFor(() => {
      expect(first.result.current.status).toBe('success');
    });
    first.result.current.data?.pop();

    const second = renderHookWithProviders(() => useMyServices());
    await waitFor(() => {
      expect(second.result.current.status).toBe('success');
    });

    expect(second.result.current.data).toEqual(EXAMPLE_SERVICES);
  });
});
