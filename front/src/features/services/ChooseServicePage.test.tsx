import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import {
  EMERGENCY,
  PEDIATRICS,
  S1,
  S2,
  createQueryClientWithFailedServices,
} from '@/test/services';
import { ChooseServicePage } from './ChooseServicePage';

const EMPTY_NOTICE = 'Todavía no tienes acceso a ningún servicio. Contacta con tu administrador.';

function servicePath(serviceId: string): string {
  return `/${serviceId}/cuadrantes`;
}

describe('ChooseServicePage', () => {
  it('muestra «Elige un servicio» y un enlace a los Cuadrantes de cada servicio cuando hay varios', () => {
    renderWithProviders(<ChooseServicePage servicePath={servicePath} />, {
      services: [PEDIATRICS, EMERGENCY],
    });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Elige un servicio' }),
    ).toBeInTheDocument();
    const links = within(screen.getByRole('list')).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Pediatría', `/${S1}/cuadrantes`],
      ['Urgencias', `/${S2}/cuadrantes`],
    ]);
    expect(screen.queryByText(EMPTY_NOTICE)).not.toBeInTheDocument();
  });

  it('muestra el aviso y ningún enlace de servicio cuando no tiene acceso a ningún servicio', () => {
    renderWithProviders(<ChooseServicePage servicePath={servicePath} />, { services: [] });

    expect(screen.getByText(EMPTY_NOTICE)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it.each([
    { description: 'con varios servicios', services: [PEDIATRICS, EMERGENCY] },
    { description: 'sin servicios', services: [] },
  ])('cierra la sesión cuando se pulsa «Cerrar sesión» $description', async ({ services }) => {
    const user = userEvent.setup();
    const { gateway } = renderWithProviders(<ChooseServicePage servicePath={servicePath} />, {
      services,
    });

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(gateway.signOut).toHaveBeenCalledTimes(1);
  });

  it('muestra «Cargando…» y ningún servicio ni aviso mientras la lista carga', async () => {
    renderWithProviders(<ChooseServicePage servicePath={servicePath} />);

    expect(screen.getByRole('status')).toHaveTextContent('Cargando…');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByText(EMPTY_NOTICE)).not.toBeInTheDocument();
    // Sin título todavía: quien tiene un solo servicio no llega a ver «Elige un servicio».
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();

    // La lista real (el servicio de ejemplo) acaba resolviéndose.
    expect(await screen.findByRole('link', { name: 'Servicio de ejemplo' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Elige un servicio' }),
    ).toBeInTheDocument();
  });

  it('avisa y permite reintentar y cerrar sesión cuando la lista no se puede cargar', async () => {
    const user = userEvent.setup();
    const queryClient = await createQueryClientWithFailedServices();

    const { gateway } = renderWithProviders(<ChooseServicePage servicePath={servicePath} />, {
      queryClient,
    });

    expect(screen.getByRole('alert')).toHaveTextContent('No se han podido cargar tus servicios.');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('link', { name: 'Servicio de ejemplo' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(gateway.signOut).toHaveBeenCalledTimes(1);
  });
});
