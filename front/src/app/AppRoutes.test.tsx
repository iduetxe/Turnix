import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
