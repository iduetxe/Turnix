import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, type AuthOption } from '@/test/renderWithProviders';
import { EMERGENCY, PEDIATRICS, S1 } from '@/test/services';
import { AppRoutes } from './AppRoutes';

const SIGNED_OUT: AuthOption = { status: 'signedOut' };

/** Comprueba una pantalla sin menú: un main, sin banner ni navegación, y el logo arriba hacia `/`. */
function expectPlainScreen(title: string): void {
  const main = screen.getByRole('main');
  expect(screen.getAllByRole('main')).toHaveLength(1);
  expect(screen.queryByRole('banner')).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Abrir menú' })).not.toBeInTheDocument();

  const heading = within(main).getByRole('heading', { level: 1, name: title });
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  const logo = screen.getByRole('link', { name: 'Turnix' });
  expect(logo).toHaveAttribute('href', '/');
  // El logo va arriba: antes del encabezado de la pantalla en el orden del documento.
  expect(logo.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

describe('App', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fija el título del documento con Turnix cuando se monta en el inicio', () => {
    document.title = '';

    renderWithProviders(<AppRoutes />, { services: [PEDIATRICS] });

    expect(document.title).toBe('Turnix');
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('mantiene el título Turnix en la página no encontrada', () => {
    document.title = '';

    renderWithProviders(<AppRoutes />, { route: '/cualquier/ruta', services: [PEDIATRICS] });

    expect(document.title).toBe('Turnix');
  });

  it('mantiene el título Turnix en el inicio de sesión', () => {
    document.title = '';

    renderWithProviders(<AppRoutes />, { route: '/login', auth: SIGNED_OUT });

    expect(document.title).toBe('Turnix');
  });

  it.each([
    { route: '/estado', title: 'Turnix', services: [PEDIATRICS] },
    { route: '/catalogo-ui', title: 'Catálogo de componentes', services: [PEDIATRICS] },
    { route: '/cualquier/ruta', title: 'Página no encontrada', services: [PEDIATRICS] },
    { route: `/${S1}/cuadrantes`, title: 'Página no encontrada', services: [EMERGENCY] },
    { route: '/', title: 'Elige un servicio', services: [PEDIATRICS, EMERGENCY] },
    { route: '/', title: 'Elige un servicio', services: [] },
  ])(
    'muestra «$title» en $route sin menú ni barra superior, con el logo arriba como enlace a /',
    ({ route, title, services }) => {
      vi.stubEnv('VITE_APP_ENV', 'dev');

      renderWithProviders(<AppRoutes />, { route, services });

      expectPlainScreen(title);
    },
  );

  it.each([
    { route: '/login', title: 'Accede a Turnix' },
    { route: '/recuperar-contrasena', title: '¿Has olvidado tu contraseña?' },
  ])(
    'muestra «$title» en $route sin menú ni barra superior, con el logo sobre el formulario',
    ({ route, title }) => {
      renderWithProviders(<AppRoutes />, { route, auth: SIGNED_OUT });

      expectPlainScreen(title);
    },
  );

  it.each([
    { route: `/${S1}/servicio/perfiles`, banners: 1 },
    { route: `/${S1}/otra-cosa`, banners: 1 },
    { route: '/estado', banners: 0 },
    { route: '/cualquier/ruta', banners: 0 },
  ])('tiene exactamente un main y $banners banner en $route', ({ route, banners }) => {
    renderWithProviders(<AppRoutes />, { route, services: [PEDIATRICS] });

    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.queryAllByRole('banner')).toHaveLength(banners);
  });
});
