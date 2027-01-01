import { useQueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { createApiClient } from '@/api/client';
import { useMyServices } from '@/api/services';
import { useSession } from '@/auth/useSession';
import { FakeAuthGateway, TEST_USER } from './FakeAuthGateway';
import { PING_URL } from './msw/handlers';
import { server } from './msw/server';
import { renderHookWithProviders, renderWithProviders } from './renderWithProviders';
import { EMERGENCY, EXAMPLE_SERVICE, PEDIATRICS } from './services';

function Probe() {
  const { t } = useTranslation();
  const location = useLocation();
  const queryClient = useQueryClient();
  const retry = queryClient.getDefaultOptions().queries?.retry;

  return (
    <>
      <h1>{t('app.title')}</h1>
      <p>{`ruta: ${location.pathname}`}</p>
      <p>{`reintentos: ${String(retry)}`}</p>
    </>
  );
}

describe('renderWithProviders', () => {
  it('monta i18n, el router en la ruta indicada y un QueryClient sin reintentos', () => {
    renderWithProviders(<Probe />, { route: '/periodos/2027' });

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByText('ruta: /periodos/2027')).toBeInTheDocument();
    expect(screen.getByText('reintentos: false')).toBeInTheDocument();
  });

  it('usa la ruta / cuando no se indica ninguna', () => {
    renderWithProviders(<Probe />);

    expect(screen.getByText('ruta: /')).toBeInTheDocument();
  });

  it('crea un QueryClient nuevo en cada render', () => {
    const first = renderWithProviders(<Probe />);
    first.unmount();
    const second = renderWithProviders(<Probe />);

    expect(second.queryClient).not.toBe(first.queryClient);
  });
});

function capturePingAuthorization(): (string | null)[] {
  const authorizations: (string | null)[] = [];
  server.use(
    http.get(PING_URL, ({ request }) => {
      authorizations.push(request.headers.get('Authorization'));
      return HttpResponse.json({ message: 'pong', version: 'test' });
    }),
  );
  return authorizations;
}

describe('renderWithProviders (opción auth)', () => {
  it('monta una sesión iniciada con el token token-de-prueba cuando no se indica auth', async () => {
    const authorizations = capturePingAuthorization();

    const { result, gateway } = renderHookWithProviders(() => useSession());
    await createApiClient().GET('/api/v1/ping');

    expect(result.current.session).toEqual({ status: 'signedIn', forbidden: false });
    expect(gateway).toBeInstanceOf(FakeAuthGateway);
    expect(authorizations).toEqual(['Bearer token-de-prueba']);
  });

  it('usa el token indicado cuando la sesión está iniciada con token', async () => {
    const authorizations = capturePingAuthorization();

    renderHookWithProviders(() => useSession(), {
      auth: { status: 'signedIn', token: 'otro-token' },
    });
    await createApiClient().GET('/api/v1/ping');

    expect(authorizations).toEqual(['Bearer otro-token']);
  });

  it('monta la sesión cerrada cuando auth es signedOut', () => {
    const { result } = renderHookWithProviders(() => useSession(), {
      auth: { status: 'signedOut' },
    });

    expect(result.current.session).toEqual({ status: 'signedOut' });
  });

  it('monta la sesión sin resolver cuando auth es loading', () => {
    const { result } = renderHookWithProviders(() => useSession(), {
      auth: { status: 'loading' },
    });

    expect(result.current.session).toEqual({ status: 'loading' });
  });

  it('usa el doble indicado cuando auth trae un gateway', () => {
    const gateway = new FakeAuthGateway({ user: TEST_USER });

    const result = renderWithProviders(<Probe />, { auth: { gateway } });

    expect(result.gateway).toBe(gateway);
    expect(gateway.subscribe).toHaveBeenCalled();
  });
});

function ServiceNames() {
  const services = useMyServices();
  return <p>{`servicios: ${(services.data ?? []).map((service) => service.name).join(', ')}`}</p>;
}

describe('renderWithProviders (opción services)', () => {
  it('entrega los servicios indicados desde el primer render cuando se pasa services', () => {
    const { result } = renderHookWithProviders(() => useMyServices(), {
      services: [PEDIATRICS, EMERGENCY],
    });

    expect(result.current.status).toBe('success');
    expect(result.current.data).toEqual([
      { id: '11111111-1111-4111-8111-111111111111', name: 'Pediatría' },
      { id: '22222222-2222-4222-8222-222222222222', name: 'Urgencias' },
    ]);
  });

  it('entrega los servicios indicados a los componentes cuando se pasa services', () => {
    renderWithProviders(<ServiceNames />, { services: [PEDIATRICS, EMERGENCY] });

    expect(screen.getByText('servicios: Pediatría, Urgencias')).toBeInTheDocument();
  });

  it('entrega una lista vacía cuando services es una lista vacía', () => {
    const { result } = renderHookWithProviders(() => useMyServices(), { services: [] });

    expect(result.current.status).toBe('success');
    expect(result.current.data).toEqual([]);
  });

  it('conserva los servicios indicados cuando se vacía el QueryClient (cierre de sesión)', async () => {
    const { result, queryClient, rerender } = renderHookWithProviders(() => useMyServices(), {
      services: [PEDIATRICS, EMERGENCY],
    });

    queryClient.clear();
    rerender();

    await waitFor(() => {
      expect(result.current.data).toEqual([PEDIATRICS, EMERGENCY]);
    });
  });

  it('resuelve el servicio de ejemplo cuando no se pasa services', async () => {
    const { result } = renderHookWithProviders(() => useMyServices());

    expect(result.current.status).toBe('pending');
    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });
    expect(result.current.data).toEqual([EXAMPLE_SERVICE]);
    expect(EXAMPLE_SERVICE).toEqual({
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Servicio de ejemplo',
    });
  });
});
