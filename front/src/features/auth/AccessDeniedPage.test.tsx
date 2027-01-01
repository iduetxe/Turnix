import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import { AccessDeniedPage } from './AccessDeniedPage';

describe('AccessDeniedPage', () => {
  it('muestra «Acceso no autorizado» y la indicación de contactar con su administrador', () => {
    renderWithProviders(<AccessDeniedPage />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Acceso no autorizado' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/contacta con tu administrador/)).toBeInTheDocument();
  });

  it('cierra la sesión cuando se pulsa «Cerrar sesión»', async () => {
    const user = userEvent.setup();
    const { gateway } = renderWithProviders(<AccessDeniedPage />);

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(gateway.signOut).toHaveBeenCalledTimes(1);
  });
});
