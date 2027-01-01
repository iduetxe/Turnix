import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LocationProbe, currentPath } from '@/test/LocationProbe';
import { renderWithProviders } from '@/test/renderWithProviders';
import { EMERGENCY, PEDIATRICS, S1 } from '@/test/services';
import { AppRoutes } from './AppRoutes';

function renderNotFound(services = [PEDIATRICS]) {
  return renderWithProviders(
    <>
      <AppRoutes />
      <LocationProbe />
    </>,
    { route: '/cualquier/ruta', services },
  );
}

describe('NotFoundPage', () => {
  it('muestra «Página no encontrada» y el enlace «Volver al inicio» cuando la ruta no existe', () => {
    renderNotFound();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/');
  });

  it('lleva a los Cuadrantes de su servicio cuando se pulsa «Volver al inicio» con un solo servicio', async () => {
    const user = userEvent.setup();
    renderNotFound();

    await user.click(screen.getByRole('link', { name: 'Volver al inicio' }));

    expect(currentPath()).toBe(`/${S1}/cuadrantes`);
    expect(screen.getByText('En progreso')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Página no encontrada' })).not.toBeInTheDocument();
  });

  it('lleva a «Elige un servicio» cuando se pulsa «Volver al inicio» con varios servicios', async () => {
    const user = userEvent.setup();
    renderNotFound([PEDIATRICS, EMERGENCY]);

    await user.click(screen.getByRole('link', { name: 'Volver al inicio' }));

    expect(currentPath()).toBe('/');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Elige un servicio' }),
    ).toBeInTheDocument();
  });

  it('muestra «Página no encontrada» dentro de un servicio cuando la ruta no existe en él', () => {
    renderWithProviders(<AppRoutes />, { route: `/${S1}/otra-cosa`, services: [PEDIATRICS] });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Página no encontrada' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/');
  });
});
