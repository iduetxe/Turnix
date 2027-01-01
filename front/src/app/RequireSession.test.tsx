import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createApiClient } from '@/api/client';
import { FakeAuthGateway, TEST_USER } from '@/test/FakeAuthGateway';
import { ME_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderWithProviders, type AuthOption } from '@/test/renderWithProviders';
import { PEDIATRICS, S1 } from '@/test/services';
import { AppRoutes } from './AppRoutes';
import { RequireSession } from './RequireSession';

/** Muestra lo que la guarda deja en el `state` del router al llevar al inicio de sesión. */
function LoginProbe() {
  const location = useLocation();
  return <p>{`login state=${JSON.stringify(location.state)}`}</p>;
}

function renderGuard(auth: AuthOption, route = '/privada?x=1') {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginProbe />} />
      <Route element={<RequireSession />}>
        <Route path="/privada" element={<p>contenido protegido</p>} />
      </Route>
    </Routes>,
    { route, auth },
  );
}

describe('RequireSession', () => {
  it('muestra «Cargando…» en role="status" y ni el login ni el contenido mientras se resuelve la sesión', () => {
    renderGuard({ status: 'loading' });

    expect(screen.getByRole('status')).toHaveTextContent('Cargando…');
    expect(screen.queryByText('contenido protegido')).not.toBeInTheDocument();
    expect(screen.queryByText(/login state/)).not.toBeInTheDocument();
  });

  it('lleva al inicio de sesión con la ruta pedida en el state cuando no hay sesión', () => {
    renderGuard({ status: 'signedOut' });

    expect(screen.queryByText('contenido protegido')).not.toBeInTheDocument();
    const text = screen.getByText(/login state/).textContent;
    expect(text).toContain('"pathname":"/privada"');
    expect(text).toContain('"search":"?x=1"');
    expect(text).not.toContain('expired');
  });

  it('lleva al inicio de sesión con reason expired cuando la sesión caduca por un 401', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.json({ status: 401 }, { status: 401 })));
    renderGuard({ status: 'signedIn' });
    expect(screen.getByText('contenido protegido')).toBeInTheDocument();

    await act(async () => {
      await createApiClient().GET('/api/v1/me');
    });

    expect(await screen.findByText(/"reason":"expired"/)).toBeInTheDocument();
  });

  it('muestra «Acceso no autorizado» en lugar del contenido cuando el back responde 403', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.json({ status: 403 }, { status: 403 })));
    renderGuard({ gateway: new FakeAuthGateway({ user: TEST_USER }) });

    await act(async () => {
      await createApiClient().GET('/api/v1/me');
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Acceso no autorizado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('contenido protegido')).not.toBeInTheDocument();
  });

  it('muestra el contenido cuando hay sesión', () => {
    renderGuard({ status: 'signedIn' });

    expect(screen.getByText('contenido protegido')).toBeInTheDocument();
  });
});

/** Comprueba que no hay nada del layout de un servicio: ni barra, ni menú, ni panel. */
function expectNoNavigation(): void {
  expect(screen.queryByRole('banner')).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Abrir menú' })).not.toBeInTheDocument();
}

describe('RequireSession (datos del usuario en todas las rutas con sesión)', () => {
  it('pide /me también fuera de un servicio, aunque la pantalla no lo use', async () => {
    let calls = 0;
    server.use(
      http.get(ME_URL, () => {
        calls += 1;
        return HttpResponse.json({
          name: 'Ana García',
          email: 'ana.garcia@example.com',
          is_super_admin: false,
        });
      }),
    );

    renderGuard({ status: 'signedIn' }, '/privada');

    await waitFor(() => {
      expect(calls).toBe(1);
    });
    expect(screen.getByText('contenido protegido')).toBeInTheDocument();
  });

  it('no pide /me mientras se resuelve la sesión ni sin sesión', () => {
    let calls = 0;
    server.use(
      http.get(ME_URL, () => {
        calls += 1;
        return HttpResponse.json({ status: 401 }, { status: 401 });
      }),
    );

    const loading = renderGuard({ status: 'loading' });
    loading.unmount();
    renderGuard({ status: 'signedOut' });

    expect(calls).toBe(0);
  });

  it.each([`/${S1}/cuadrantes`, '/estado'])(
    'muestra «Acceso no autorizado» con el logo y sin navegación en %s cuando /me responde 403',
    async (route) => {
      server.use(http.get(ME_URL, () => HttpResponse.json({ status: 403 }, { status: 403 })));

      renderWithProviders(<AppRoutes />, { route, services: [PEDIATRICS] });

      const heading = await screen.findByRole('heading', {
        level: 1,
        name: 'Acceso no autorizado',
      });
      expect(screen.getAllByRole('main')).toHaveLength(1);
      expect(screen.getByRole('main')).toContainElement(heading);
      expect(screen.getByRole('link', { name: 'Turnix' })).toHaveAttribute('href', '/');
      expectNoNavigation();
      expect(screen.queryByText('En progreso')).not.toBeInTheDocument();
      expect(screen.queryByText(/^Entorno:/)).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  it.each([`/${S1}/cuadrantes`, '/estado', '/'])(
    'muestra «Cargando…» con el logo y sin navegación en %s mientras se resuelve la sesión',
    (route) => {
      renderWithProviders(<AppRoutes />, {
        route,
        auth: { status: 'loading' },
        services: [PEDIATRICS],
      });

      expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('Cargando…');
      expect(screen.getAllByRole('main')).toHaveLength(1);
      expect(screen.getByRole('link', { name: 'Turnix' })).toHaveAttribute('href', '/');
      expectNoNavigation();
      expect(screen.queryByText('En progreso')).not.toBeInTheDocument();
    },
  );
});
