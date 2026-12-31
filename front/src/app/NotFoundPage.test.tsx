import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import { AppRoutes } from './AppRoutes';

describe('NotFoundPage', () => {
  it('muestra «Página no encontrada» y el enlace «Volver al inicio» cuando la ruta no existe', () => {
    renderWithProviders(<AppRoutes />, { route: '/cualquier/ruta' });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/');
  });

  it('lleva a la página inicial cuando se pulsa «Volver al inicio»', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { route: '/cualquier/ruta' });

    await user.click(screen.getByRole('link', { name: 'Volver al inicio' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
  });
});
