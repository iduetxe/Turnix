import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LocationProbe, currentPath } from '@/test/LocationProbe';
import { renderWithProviders } from '@/test/renderWithProviders';
import {
  EJ,
  EMERGENCY,
  PEDIATRICS,
  S1,
  S2,
  createQueryClientWithFailedServices,
} from '@/test/services';
import { AppRoutes } from './AppRoutes';
import { ServiceScope } from './ServiceScope';
import { useCurrentService } from './useCurrentService';

function renderRoutes(route: string, services = [PEDIATRICS, EMERGENCY]) {
  return renderWithProviders(
    <>
      <AppRoutes />
      <LocationProbe />
    </>,
    { route, services },
  );
}

const NOT_FOUND = { level: 1, name: 'Página no encontrada' } as const;

describe('ServiceScope (redirecciones dentro de un servicio)', () => {
  it.each([
    { from: `/${S1}`, to: `/${S1}/cuadrantes` },
    { from: `/${S1}/equidad`, to: `/${S1}/equidad/anual` },
    { from: `/${S1}/servicio`, to: `/${S1}/servicio/perfiles` },
    { from: `/${S1}/plantilla/7`, to: `/${S1}/plantilla/7/datos` },
    { from: `/${S1}/cuadrantes/12`, to: `/${S1}/cuadrantes/12/peticiones` },
    { from: `/${S2}/equidad/`, to: `/${S2}/equidad/anual` },
  ])('lleva de $from a $to', ({ from, to }) => {
    renderRoutes(from);

    expect(currentPath()).toBe(to);
    expect(screen.getByText('En progreso')).toBeInTheDocument();
  });

  it('redirige sin dejar la ruta intermedia en el historial, para no romper el botón atrás', async () => {
    function HistoryControls() {
      const navigate = useNavigate();
      return (
        <>
          <button type="button" onClick={() => void navigate(`/${S1}/servicio`)}>
            ir a Servicio
          </button>
          <button type="button" onClick={() => void navigate(-1)}>
            atrás
          </button>
        </>
      );
    }
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <AppRoutes />
        <LocationProbe />
        <HistoryControls />
      </>,
      { route: `/${S1}/cuadrantes`, services: [PEDIATRICS] },
    );

    await user.click(screen.getByRole('button', { name: 'ir a Servicio' }));
    expect(currentPath()).toBe(`/${S1}/servicio/perfiles`);

    await user.click(screen.getByRole('button', { name: 'atrás' }));
    expect(currentPath()).toBe(`/${S1}/cuadrantes`);
  });
});

describe('ServiceScope (vistas de un servicio)', () => {
  it.each([
    'cuadrantes',
    'plantilla',
    'equidad/anual',
    'equidad/periodo',
    'servicio/perfiles',
    'servicio/mananas',
    'servicio/guardias',
    'servicio/calendario',
    'plantilla/7/datos',
    'plantilla/7/contrato',
    'plantilla/7/actividades',
    'plantilla/7/equidad',
    'cuadrantes/12/peticiones',
    'cuadrantes/12/cuadrante',
  ])('muestra «En progreso» en %s dentro de un servicio', (view) => {
    renderRoutes(`/${S1}/${view}`);

    expect(within(screen.getByRole('main')).getByText('En progreso')).toBeInTheDocument();
    expect(screen.getByText('Estamos construyendo esta pantalla.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', NOT_FOUND)).not.toBeInTheDocument();
    expect(currentPath()).toBe(`/${S1}/${view}`);
  });

  it.each(['servicio/turnos', 'plantilla/7/nominas', 'otra-cosa', 'cuadrantes/12/cuadrante/extra'])(
    'muestra «Página no encontrada» en %s, que no existe dentro del servicio',
    (view) => {
      renderRoutes(`/${S1}/${view}`);

      expect(screen.getByRole('heading', NOT_FOUND)).toBeInTheDocument();
      expect(screen.queryByText('En progreso')).not.toBeInTheDocument();
    },
  );
});

describe('ServiceScope (servicio sin acceso o inexistente)', () => {
  it.each([`/${S2}/cuadrantes`, `/${S2}`, '/cualquier/ruta', '/cuadrantes'])(
    'muestra «Página no encontrada» en %s, sin nombrar el servicio, cuando solo tiene acceso a otro',
    (route) => {
      renderRoutes(route, [PEDIATRICS]);

      expect(screen.getByRole('heading', NOT_FOUND)).toBeInTheDocument();
      expect(screen.queryByText('En progreso')).not.toBeInTheDocument();
      expect(screen.queryByText(/Urgencias/)).not.toBeInTheDocument();
      expect(currentPath()).toBe(route);
    },
  );

  it('muestra «Página no encontrada» en cualquier servicio cuando no tiene acceso a ninguno', () => {
    renderRoutes(`/${S1}/cuadrantes`, []);

    expect(screen.getByRole('heading', NOT_FOUND)).toBeInTheDocument();
  });

  it('acepta el identificador del servicio en mayúsculas', () => {
    const neonatology = { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', name: 'Neonatología' };

    renderRoutes('/AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE/servicio/guardias', [neonatology]);

    expect(screen.getByText('En progreso')).toBeInTheDocument();
    expect(screen.queryByRole('heading', NOT_FOUND)).not.toBeInTheDocument();
  });

  it('acepta el identificador en minúsculas cuando la lista lo trae en mayúsculas', () => {
    const neonatology = { id: 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE', name: 'Neonatología' };

    renderRoutes('/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee/cuadrantes', [neonatology]);

    expect(screen.getByText('En progreso')).toBeInTheDocument();
  });
});

describe('ServiceScope (lista de servicios sin resolver)', () => {
  it('muestra «Cargando…» y ni el contenido ni «Página no encontrada» mientras la lista está pending', async () => {
    renderWithProviders(<AppRoutes />, { route: `/${EJ}/cuadrantes` });

    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('Cargando…');
    expect(screen.queryByText('En progreso')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', NOT_FOUND)).not.toBeInTheDocument();

    expect(await screen.findByText('En progreso')).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });

  it('muestra «Cargando…» antes de «Página no encontrada» cuando el servicio no está en la lista', async () => {
    renderWithProviders(<AppRoutes />, { route: `/${S1}/cuadrantes` });

    expect(screen.getByRole('status')).toHaveTextContent('Cargando…');
    expect(screen.queryByRole('heading', NOT_FOUND)).not.toBeInTheDocument();

    expect(await screen.findByRole('heading', NOT_FOUND)).toBeInTheDocument();
    expect(screen.queryByText('En progreso')).not.toBeInTheDocument();
  });

  it('avisa con «Reintentar» y sin contenido cuando la lista no se puede cargar, y la recupera al reintentar', async () => {
    const user = userEvent.setup();
    const queryClient = await createQueryClientWithFailedServices();
    renderWithProviders(<AppRoutes />, { route: `/${EJ}/cuadrantes`, queryClient });

    expect(within(screen.getByRole('main')).getByRole('alert')).toHaveTextContent(
      'No se han podido cargar tus servicios.',
    );
    expect(screen.queryByText('En progreso')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', NOT_FOUND)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('En progreso')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('useCurrentService', () => {
  function CurrentServiceProbe() {
    const { service, services } = useCurrentService();
    return (
      <p>{`actual: ${service.name} (${service.id}); servicios: ${services.map((item) => item.name).join(', ')}`}</p>
    );
  }

  function renderProbe(route: string) {
    return renderWithProviders(
      <Routes>
        <Route path=":serviceId" element={<ServiceScope />}>
          <Route path="*" element={<CurrentServiceProbe />} />
        </Route>
      </Routes>,
      { route, services: [PEDIATRICS, EMERGENCY] },
    );
  }

  it('entrega el servicio de la URL y la lista de servicios del usuario', () => {
    renderProbe(`/${S2}/servicio/guardias`);

    expect(
      screen.getByText(`actual: Urgencias (${S2}); servicios: Pediatría, Urgencias`),
    ).toBeInTheDocument();
  });

  it('cambia de servicio cuando cambia la URL', () => {
    const first = renderProbe(`/${S1}/cuadrantes`);
    expect(screen.getByText(/^actual: Pediatría/)).toBeInTheDocument();
    first.unmount();

    renderProbe(`/${S2}/cuadrantes`);

    expect(screen.getByText(/^actual: Urgencias/)).toBeInTheDocument();
  });

  it('falla con un mensaje claro cuando se usa fuera de un servicio', () => {
    expect(() => renderWithProviders(<CurrentServiceProbe />)).toThrow(
      'useCurrentService must be used inside ServiceScope',
    );
  });
});
