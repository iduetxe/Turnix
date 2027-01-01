import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeAuthGateway, TEST_USER } from '@/test/FakeAuthGateway';
import { ME_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { AppRoutes } from './AppRoutes';

describe('AppRoutes', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('muestra el catálogo de componentes en /catalogo-ui cuando VITE_APP_ENV es dev', () => {
    vi.stubEnv('VITE_APP_ENV', 'dev');

    renderWithProviders(<AppRoutes />, { route: '/catalogo-ui' });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Catálogo de componentes' }),
    ).toBeInTheDocument();
  });

  it('muestra «Página no encontrada» en /catalogo-ui cuando VITE_APP_ENV es prod', () => {
    vi.stubEnv('VITE_APP_ENV', 'prod');

    renderWithProviders(<AppRoutes />, { route: '/catalogo-ui' });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Catálogo de componentes' }),
    ).not.toBeInTheDocument();
  });
});

async function signInThroughForm(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(screen.getByLabelText('Email'), 'ana.garcia@example.com');
  await user.type(screen.getByLabelText('Contraseña'), 'secreto-de-prueba');
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
}

describe('AppRoutes (rutas protegidas)', () => {
  it.each(['/', '/catalogo-ui', '/cualquier/ruta'])(
    'muestra el inicio de sesión y no el contenido en %s cuando no hay sesión',
    (route) => {
      renderWithProviders(<AppRoutes />, { route, auth: { status: 'signedOut' } });

      expect(
        screen.getByRole('heading', { level: 1, name: 'Accede a Turnix' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Turnix' })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Catálogo de componentes' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Página no encontrada' }),
      ).not.toBeInTheDocument();
    },
  );

  it('lleva a /catalogo-ui cuando inicia sesión tras haberla pedido sin sesión', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { route: '/catalogo-ui', auth: { status: 'signedOut' } });

    await signInThroughForm(user);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Catálogo de componentes' }),
    ).toBeInTheDocument();
  });

  it('lleva a /catalogo-ui cuando Firebase emite el usuario estando en el inicio de sesión', async () => {
    const gateway = new FakeAuthGateway({ user: null });
    renderWithProviders(<AppRoutes />, { route: '/catalogo-ui', auth: { gateway } });

    act(() => {
      gateway.emit(TEST_USER);
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Catálogo de componentes' }),
    ).toBeInTheDocument();
  });

  it('muestra «Cargando…» y ni el inicio de sesión ni el contenido mientras se resuelve la sesión', () => {
    renderWithProviders(<AppRoutes />, { route: '/', auth: { status: 'loading' } });

    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('Cargando…');
    expect(screen.queryByRole('heading', { name: 'Accede a Turnix' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Turnix' })).not.toBeInTheDocument();
  });

  it('lleva a la portada cuando abre /login con sesión iniciada', () => {
    renderWithProviders(<AppRoutes />, { route: '/login' });

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Accede a Turnix' })).not.toBeInTheDocument();
  });

  it('muestra «Acceso no autorizado» en lugar del contenido cuando /api/v1/me responde 403', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.json({ status: 403 }, { status: 403 })));

    renderWithProviders(<AppRoutes />, { route: '/catalogo-ui' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Acceso no autorizado' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Catálogo de componentes' }),
    ).not.toBeInTheDocument();
  });

  it('vuelve al inicio de sesión con el aviso de caducada tras un 401 y, al entrar, regresa a /catalogo-ui', async () => {
    const user = userEvent.setup();
    let meStatus = 401;
    server.use(
      http.get(ME_URL, () =>
        meStatus === 401
          ? HttpResponse.json({ status: 401 }, { status: 401 })
          : HttpResponse.json({
              name: 'Ana García',
              email: 'ana.garcia@example.com',
              is_super_admin: false,
            }),
      ),
    );
    const { gateway } = renderWithProviders(<AppRoutes />, { route: '/catalogo-ui' });

    expect(await screen.findByRole('heading', { name: 'Accede a Turnix' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Tu sesión ha caducado. Vuelve a iniciar sesión.',
    );
    expect(gateway.signOut).toHaveBeenCalledTimes(1);

    meStatus = 200;
    await signInThroughForm(user);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Catálogo de componentes' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Hola, Ana García')).toBeInTheDocument();
  });

  it('muestra la recuperación de contraseña sin sesión en /recuperar-contrasena', () => {
    renderWithProviders(<AppRoutes />, {
      route: '/recuperar-contrasena',
      auth: { status: 'signedOut' },
    });

    expect(
      screen.getByRole('heading', { level: 1, name: '¿Has olvidado tu contraseña?' }),
    ).toBeInTheDocument();
  });
});
