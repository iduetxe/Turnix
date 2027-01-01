import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeAuthGateway, TEST_USER } from '@/test/FakeAuthGateway';
import { LocationProbe, currentPath } from '@/test/LocationProbe';
import { ME_URL, PING_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { EJ, EMERGENCY, PEDIATRICS, S1, S2 } from '@/test/services';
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

  it('muestra «Página no encontrada» en /catalogo-ui cuando VITE_APP_ENV es prod', async () => {
    vi.stubEnv('VITE_APP_ENV', 'prod');

    renderWithProviders(<AppRoutes />, { route: '/catalogo-ui' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Página no encontrada' }),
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

describe('AppRoutes (página de estado)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('muestra la página de estado con el entorno y el estado del API en /estado cuando hay sesión', async () => {
    vi.stubEnv('VITE_APP_ENV', 'dev');
    server.use(
      http.get(PING_URL, () => HttpResponse.json({ message: 'pong', version: '3f2c1ab' })),
    );

    renderWithProviders(<AppRoutes />, { route: '/estado' });

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByText('Entorno: dev')).toBeInTheDocument();
    expect(await screen.findByText('API: pong (versión 3f2c1ab)')).toBeInTheDocument();
  });

  it('lleva al inicio de sesión en /estado cuando no hay sesión y, al entrar, a la página de estado', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { route: '/estado', auth: { status: 'signedOut' } });

    expect(screen.getByRole('heading', { level: 1, name: 'Accede a Turnix' })).toBeInTheDocument();
    expect(screen.queryByText(/^Entorno:/)).not.toBeInTheDocument();

    await signInThroughForm(user);

    expect(await screen.findByText(/^Entorno:/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
  });
});

describe('AppRoutes (rutas protegidas)', () => {
  it.each(['/', '/catalogo-ui', `/${EJ}/servicio/guardias`, '/cualquier/ruta'])(
    'muestra el inicio de sesión y no el contenido en %s cuando no hay sesión',
    (route) => {
      renderWithProviders(<AppRoutes />, { route, auth: { status: 'signedOut' } });

      expect(
        screen.getByRole('heading', { level: 1, name: 'Accede a Turnix' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Turnix' })).not.toBeInTheDocument();
      expect(screen.queryByText('En progreso')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Elige un servicio' })).not.toBeInTheDocument();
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
    expect(screen.queryByText('En progreso')).not.toBeInTheDocument();
  });

  it('lleva al inicio (los Cuadrantes del servicio de ejemplo) cuando abre /login con sesión iniciada', async () => {
    renderWithProviders(
      <>
        <AppRoutes />
        <LocationProbe />
      </>,
      { route: '/login' },
    );

    expect(await screen.findByText('En progreso')).toBeInTheDocument();
    expect(currentPath()).toBe(`/${EJ}/cuadrantes`);
    expect(screen.queryByRole('heading', { name: 'Accede a Turnix' })).not.toBeInTheDocument();
  });

  it('lleva a «Elige un servicio» cuando abre /login con sesión iniciada y varios servicios', () => {
    renderWithProviders(
      <>
        <AppRoutes />
        <LocationProbe />
      </>,
      { route: '/login', services: [PEDIATRICS, EMERGENCY] },
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Elige un servicio' }),
    ).toBeInTheDocument();
    expect(currentPath()).toBe('/');
  });

  it('lleva al servicio y la pestaña pedidos cuando inicia sesión tras abrir su enlace sin sesión', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <AppRoutes />
        <LocationProbe />
      </>,
      {
        route: `/${S2}/servicio/guardias`,
        auth: { status: 'signedOut' },
        services: [PEDIATRICS, EMERGENCY],
      },
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Accede a Turnix' })).toBeInTheDocument();
    expect(currentPath()).toBe('/login');
    expect(screen.queryByText('En progreso')).not.toBeInTheDocument();

    await signInThroughForm(user);

    expect(await screen.findByText('En progreso')).toBeInTheDocument();
    expect(currentPath()).toBe(`/${S2}/servicio/guardias`);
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

describe('AppRoutes (inicio según los servicios del usuario)', () => {
  function renderHome(options: Parameters<typeof renderWithProviders>[1] = {}) {
    return renderWithProviders(
      <>
        <AppRoutes />
        <LocationProbe />
      </>,
      { route: '/', ...options },
    );
  }

  it('lleva de / a los Cuadrantes del servicio de ejemplo, que es el único servicio', async () => {
    renderHome();

    expect(await screen.findByText('En progreso')).toBeInTheDocument();
    expect(currentPath()).toBe(`/${EJ}/cuadrantes`);
    expect(screen.queryByRole('heading', { name: 'Elige un servicio' })).not.toBeInTheDocument();
  });

  it('lleva de / a los Cuadrantes del servicio cuando solo tiene acceso a uno', () => {
    renderHome({ services: [PEDIATRICS] });

    expect(currentPath()).toBe(`/${S1}/cuadrantes`);
    expect(screen.getByText('En progreso')).toBeInTheDocument();
  });

  it('se queda en / y muestra «Elige un servicio» con sus servicios cuando tiene varios', () => {
    renderHome({ services: [PEDIATRICS, EMERGENCY] });

    expect(currentPath()).toBe('/');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Elige un servicio' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pediatría' })).toHaveAttribute(
      'href',
      `/${S1}/cuadrantes`,
    );
    expect(screen.getByRole('link', { name: 'Urgencias' })).toHaveAttribute(
      'href',
      `/${S2}/cuadrantes`,
    );
    expect(screen.queryByText('En progreso')).not.toBeInTheDocument();
  });

  it('lleva a los Cuadrantes de Urgencias cuando se pulsa «Urgencias» en «Elige un servicio»', async () => {
    const user = userEvent.setup();
    renderHome({ services: [PEDIATRICS, EMERGENCY] });

    await user.click(screen.getByRole('link', { name: 'Urgencias' }));

    expect(currentPath()).toBe(`/${S2}/cuadrantes`);
    expect(screen.getByText('En progreso')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Elige un servicio' })).not.toBeInTheDocument();
  });

  it('se queda en / y muestra el aviso sin servicios cuando no tiene acceso a ninguno', () => {
    renderHome({ services: [] });

    expect(currentPath()).toBe('/');
    expect(
      screen.getByText(
        'Todavía no tienes acceso a ningún servicio. Contacta con tu administrador.',
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('button', { name: 'Cerrar sesión' }),
    ).toBeInTheDocument();
  });

  it('cierra la sesión y muestra el inicio de sesión cuando se pulsa «Cerrar sesión» en «Elige un servicio»', async () => {
    const user = userEvent.setup();
    const { gateway } = renderHome({ services: [PEDIATRICS, EMERGENCY] });

    await user.click(
      within(screen.getByRole('main')).getByRole('button', { name: 'Cerrar sesión' }),
    );

    expect(gateway.signOut).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Accede a Turnix' }),
    ).toBeInTheDocument();
    expect(currentPath()).toBe('/login');
  });

  it('no llama a GET /api/v1/ping ni muestra el estado del API en los Cuadrantes del servicio', async () => {
    let pings = 0;
    server.use(
      http.get(PING_URL, () => {
        pings += 1;
        return HttpResponse.json({ message: 'pong', version: 'test' });
      }),
    );

    renderHome();

    expect(await screen.findByText('En progreso')).toBeInTheDocument();
    expect(currentPath()).toBe(`/${EJ}/cuadrantes`);
    // El nombre del usuario llega de /me: para entonces cualquier otra petición ya habría salido.
    expect(await within(screen.getByRole('banner')).findByText('Ana García')).toBeInTheDocument();
    expect(pings).toBe(0);
    expect(screen.queryByText(/^API:/)).not.toBeInTheDocument();
    expect(screen.queryByText('Comprobando conexión con el API…')).not.toBeInTheDocument();
  });
});
