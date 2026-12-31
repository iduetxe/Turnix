import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import { AppRoutes } from './AppRoutes';

describe('App', () => {
  it('fija el título del documento con Turnix cuando se monta en la portada', () => {
    document.title = '';

    renderWithProviders(<AppRoutes />);

    expect(document.title).toBe('Turnix');
    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it('mantiene el título Turnix en la página no encontrada', () => {
    document.title = '';

    renderWithProviders(<AppRoutes />, { route: '/cualquier/ruta' });

    expect(document.title).toBe('Turnix');
  });

  it('muestra un único main y un único banner con la portada dentro del main', () => {
    renderWithProviders(<AppRoutes />);

    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(
      within(screen.getByRole('main')).getByRole('heading', { level: 1, name: 'Turnix' }),
    ).toBeInTheDocument();
  });

  it('muestra un único main y un único banner con «Página no encontrada» dentro del main', () => {
    renderWithProviders(<AppRoutes />, { route: '/cualquier/ruta' });

    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(
      within(screen.getByRole('main')).getByRole('heading', {
        level: 1,
        name: 'Página no encontrada',
      }),
    ).toBeInTheDocument();
  });
});
