import { screen } from '@testing-library/react';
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
});
