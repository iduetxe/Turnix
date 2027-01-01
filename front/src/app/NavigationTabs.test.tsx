import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LocationProbe, currentPath } from '@/test/LocationProbe';
import { renderWithProviders } from '@/test/renderWithProviders';
import { S1 } from '@/test/services';
import { NavigationTabs } from './NavigationTabs';

function renderTabs(route: string) {
  return renderWithProviders(
    <>
      <NavigationTabs />
      <LocationProbe />
    </>,
    { route },
  );
}

/** Las pestañas de la navegación con ese nombre: [texto, href, aria-current]. */
function tabsOf(name: string): (string | null)[][] {
  return within(screen.getByRole('navigation', { name }))
    .getAllByRole('link')
    .map((link) => [
      link.textContent,
      link.getAttribute('href'),
      link.getAttribute('aria-current'),
    ]);
}

describe('NavigationTabs', () => {
  it('muestra las pestañas de Servicio con «Perfiles» como activa en /servicio/perfiles', () => {
    renderTabs(`/${S1}/servicio/perfiles`);

    expect(tabsOf('Pestañas de Servicio')).toEqual([
      ['Perfiles', `/${S1}/servicio/perfiles`, 'page'],
      ['Mañanas', `/${S1}/servicio/mananas`, null],
      ['Guardias', `/${S1}/servicio/guardias`, null],
      ['Calendario', `/${S1}/servicio/calendario`, null],
    ]);
  });

  it('lleva a /servicio/guardias y marca «Guardias» como activa cuando se pulsa', async () => {
    const user = userEvent.setup();
    renderTabs(`/${S1}/servicio/perfiles`);

    await user.click(screen.getByRole('link', { name: 'Guardias' }));

    expect(currentPath()).toBe(`/${S1}/servicio/guardias`);
    expect(screen.getByRole('link', { name: 'Guardias' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Perfiles' })).not.toHaveAttribute('aria-current');
  });

  it('muestra «Acumulado anual» y «Periodo actual» en Equidad', () => {
    renderTabs(`/${S1}/equidad/anual`);

    expect(tabsOf('Pestañas de Equidad')).toEqual([
      ['Acumulado anual', `/${S1}/equidad/anual`, 'page'],
      ['Periodo actual', `/${S1}/equidad/periodo`, null],
    ]);
  });

  it('muestra las pestañas de la ficha del trabajador, con su identificador, y «Contrato y cuotas» como activa', () => {
    renderTabs(`/${S1}/plantilla/7/contrato`);

    expect(tabsOf('Pestañas de Trabajador')).toEqual([
      ['Datos y perfiles', `/${S1}/plantilla/7/datos`, null],
      ['Contrato y cuotas', `/${S1}/plantilla/7/contrato`, 'page'],
      ['Actividades fijas', `/${S1}/plantilla/7/actividades`, null],
      ['Equidad', `/${S1}/plantilla/7/equidad`, null],
    ]);
  });

  it('muestra «Peticiones» y «Cuadrante» en la ficha del periodo', () => {
    renderTabs(`/${S1}/cuadrantes/12/cuadrante`);

    expect(tabsOf('Pestañas de Periodo')).toEqual([
      ['Peticiones', `/${S1}/cuadrantes/12/peticiones`, null],
      ['Cuadrante', `/${S1}/cuadrantes/12/cuadrante`, 'page'],
    ]);
  });

  it('marca la pestaña activa también cuando la URL acaba en barra', () => {
    renderTabs(`/${S1}/equidad/periodo/`);

    expect(screen.getByRole('link', { name: 'Periodo actual' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it.each([`/${S1}/cuadrantes`, `/${S1}/plantilla`, `/${S1}/otra-cosa`])(
    'no pinta ninguna navegación de pestañas en %s',
    (route) => {
      renderTabs(route);

      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    },
  );

  it.each([`/${S1}/servicio/perfiles`, `/${S1}/plantilla/7/contrato`, `/${S1}/cuadrantes`])(
    'no usa role="tablist" ni role="tab" en %s: son enlaces que cambian la URL',
    (route) => {
      renderTabs(route);

      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
      expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    },
  );
});
