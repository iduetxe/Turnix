import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocationProbe, currentPath } from '@/test/LocationProbe';
import { ME_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { EMERGENCY, PEDIATRICS } from '@/test/services';
import { AppRoutes } from './AppRoutes';
import { PlainLayout } from './PlainLayout';

describe('PlainLayout', () => {
  it('pinta el logo «Turnix» como enlace a / y un único main con el contenido recibido', () => {
    renderWithProviders(
      <PlainLayout>
        <p>contenido de la pantalla</p>
      </PlainLayout>,
      { auth: { status: 'signedOut' } },
    );

    const main = screen.getByRole('main');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(within(main).getByText('contenido de la pantalla')).toBeInTheDocument();
    const logo = screen.getByRole('link', { name: 'Turnix' });
    expect(logo).toHaveAttribute('href', '/');
    expect(logo.querySelectorAll('img')).toHaveLength(2);
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('pinta la ruta hija cuando se usa como ruta de layout', () => {
    renderWithProviders(
      <Routes>
        <Route element={<PlainLayout />}>
          <Route path="/pantalla" element={<p>ruta hija</p>} />
        </Route>
      </Routes>,
      { route: '/pantalla', auth: { status: 'signedOut' } },
    );

    expect(within(screen.getByRole('main')).getByText('ruta hija')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Turnix' })).toHaveAttribute('href', '/');
  });

  it('no pide /me ni muestra su aviso cuando no hay sesión', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    renderWithProviders(
      <PlainLayout>
        <p>contenido</p>
      </PlainLayout>,
      { auth: { status: 'signedOut' } },
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fetchSpy.mockRestore();
  });
});

describe('PlainLayout (pantallas sin menú de la aplicación)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function renderApp(route: string, services = [PEDIATRICS]) {
    vi.stubEnv('VITE_APP_ENV', 'dev');
    return renderWithProviders(
      <>
        <AppRoutes />
        <LocationProbe />
      </>,
      { route, services },
    );
  }

  it('lleva al inicio cuando se pulsa el logo desde una ruta inexistente', async () => {
    const user = userEvent.setup();
    renderApp('/cualquier/ruta', [PEDIATRICS, EMERGENCY]);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Turnix' }));

    expect(currentPath()).toBe('/');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Elige un servicio' }),
    ).toBeInTheDocument();
  });

  it('muestra el aviso de /me con «Reintentar» dentro del main de /estado y vuelve a pedir /me cuando responde 500', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(ME_URL, () => {
        calls += 1;
        return HttpResponse.json({ status: 500 }, { status: 500 });
      }),
    );
    renderApp('/estado');

    const main = screen.getByRole('main');
    expect(await within(main).findByRole('alert')).toHaveTextContent(
      'No se han podido cargar tus datos.',
    );
    const callsBefore = calls;

    await user.click(within(main).getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => {
      expect(calls).toBe(callsBefore + 1);
    });
    expect(within(main).getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
  });

  it('muestra el aviso de /me con «Reintentar» cuando /me falla por la red', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.error()));

    renderApp('/estado');

    expect(await within(screen.getByRole('main')).findByRole('alert')).toHaveTextContent(
      'No se han podido cargar tus datos.',
    );
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
