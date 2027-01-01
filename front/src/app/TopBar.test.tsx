import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { CurrentServiceFromUrl } from '@/test/CurrentServiceFromUrl';
import { LocationProbe, currentPath } from '@/test/LocationProbe';
import { renderWithProviders } from '@/test/renderWithProviders';
import { EMERGENCY, PEDIATRICS, S1 } from '@/test/services';
import { TopBar } from './TopBar';

function renderTopBar(route: string, onOpenMenu: () => void = () => undefined) {
  return renderWithProviders(
    <>
      <Routes>
        <Route
          path="/:serviceId/*"
          element={
            <CurrentServiceFromUrl>
              <TopBar onOpenMenu={onOpenMenu} />
            </CurrentServiceFromUrl>
          }
        />
      </Routes>
      <LocationProbe />
    </>,
    { route, services: [PEDIATRICS, EMERGENCY] },
  );
}

describe('TopBar', () => {
  it('muestra en un banner el título del área como encabezado de nivel 1, sin enlace de vuelta', () => {
    renderTopBar(`/${S1}/servicio/mananas`);

    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('heading', { level: 1, name: 'Servicio' })).toBeInTheDocument();
    expect(within(banner).getAllByRole('heading')).toHaveLength(1);
    expect(within(banner).queryByRole('link')).not.toBeInTheDocument();
  });

  it('muestra «Trabajador» y el enlace «Volver a Plantilla», que lleva a la Plantilla, en la ficha de un trabajador', async () => {
    const user = userEvent.setup();
    renderTopBar(`/${S1}/plantilla/7/contrato`);

    const banner = screen.getByRole('banner');
    expect(
      within(banner).getByRole('heading', { level: 1, name: 'Trabajador' }),
    ).toBeInTheDocument();
    const back = within(banner).getByRole('link', { name: 'Volver a Plantilla' });
    expect(back).toHaveTextContent(/^Plantilla$/);
    expect(back).toHaveAttribute('href', `/${S1}/plantilla`);
    expect(back.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');

    await user.click(back);

    expect(currentPath()).toBe(`/${S1}/plantilla`);
    expect(
      within(banner).getByRole('heading', { level: 1, name: 'Plantilla' }),
    ).toBeInTheDocument();
    expect(within(banner).queryByRole('link')).not.toBeInTheDocument();
  });

  it('muestra «Periodo» y el enlace «Volver a Cuadrantes» en la ficha de un periodo', () => {
    renderTopBar(`/${S1}/cuadrantes/12/cuadrante`);

    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('heading', { level: 1, name: 'Periodo' })).toBeInTheDocument();
    const back = within(banner).getByRole('link', { name: 'Volver a Cuadrantes' });
    expect(back).toHaveTextContent(/^Cuadrantes$/);
    expect(back).toHaveAttribute('href', `/${S1}/cuadrantes`);
  });

  it('no pinta ningún encabezado en una ruta que no es una vista: lo pone la página', () => {
    renderTopBar(`/${S1}/otra-cosa`);

    const banner = screen.getByRole('banner');
    expect(within(banner).queryByRole('heading')).not.toBeInTheDocument();
    expect(within(banner).queryByRole('link')).not.toBeInTheDocument();
  });

  it('contiene el bloque de usuario con el Servicio y el nombre', async () => {
    renderTopBar(`/${S1}/cuadrantes`);

    const banner = screen.getByRole('banner');
    const block = within(banner).getByRole('button', { name: /Pediatría/ });
    expect(await within(block).findByText('Ana García')).toBeInTheDocument();
    expect(block).toHaveAttribute('aria-haspopup', 'menu');
  });

  it('abre el menú del bloque dentro del banner, sin ocultar el resto de la página a los lectores de pantalla', async () => {
    const user = userEvent.setup();
    renderTopBar(`/${S1}/servicio/mananas`);

    await user.click(screen.getByRole('button', { name: /Pediatría/ }));

    // Sigue habiendo banner y encabezado accesibles, y el menú queda dentro de esa región.
    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('menu')).toBeInTheDocument();
    expect(within(banner).getByRole('heading', { level: 1, name: 'Servicio' })).toBeInTheDocument();
    expect(banner.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('llama a la función recibida cuando se pulsa «Abrir menú»', async () => {
    const user = userEvent.setup();
    const onOpenMenu = vi.fn();
    renderTopBar(`/${S1}/cuadrantes`, onOpenMenu);

    await user.click(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Abrir menú' }),
    );

    expect(onOpenMenu).toHaveBeenCalledTimes(1);
  });
});
