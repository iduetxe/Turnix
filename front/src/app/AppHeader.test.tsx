import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import { AppHeader } from './AppHeader';
import { AppRoutes } from './AppRoutes';

describe('AppHeader', () => {
  it('muestra un banner con el enlace «Turnix» a la portada que contiene las dos imágenes del logo', () => {
    renderWithProviders(<AppHeader />);

    const banner = screen.getByRole('banner');
    const link = within(banner).getByRole('link');
    expect(link).toHaveAccessibleName('Turnix');
    expect(link).toHaveAttribute('href', '/');
    const images = link.querySelectorAll('img');
    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute('alt', '');
    expect(images[0]?.getAttribute('src')).toMatch(/logo-symbol.*\.svg/);
    expect(images[1]).toHaveAttribute('alt', 'Turnix');
    expect(images[1]?.getAttribute('src')).toMatch(/logo-wordmark.*\.svg/);
  });

  it('lleva a la portada cuando se pulsa el logo desde una ruta inexistente', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { route: '/cualquier/ruta' });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
    ).toBeInTheDocument();

    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Turnix' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
  });
});
