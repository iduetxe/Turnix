import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LocationProbe, currentPath } from '@/test/LocationProbe';
import { renderWithProviders } from '@/test/renderWithProviders';
import { S1, S2 } from '@/test/services';
import { Sidebar } from './Sidebar';

const AREAS = ['Cuadrantes', 'Plantilla', 'Equidad', 'Servicio'];

function renderSidebar(route = `/${S1}/cuadrantes`) {
  return renderWithProviders(
    <>
      <Sidebar />
      <LocationProbe />
    </>,
    { route },
  );
}

function primaryNav(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Principal' });
}

function currentAreas(): (string | null)[] {
  return within(primaryNav())
    .getAllByRole('link')
    .filter((link) => link.hasAttribute('aria-current'))
    .map((link) => link.textContent);
}

/** Lleva el foco con el tabulador hasta el elemento, como haría alguien sin ratón. */
async function tabTo(user: ReturnType<typeof userEvent.setup>, element: HTMLElement) {
  for (let presses = 0; presses < 10 && document.activeElement !== element; presses += 1) {
    await user.tab();
  }
  expect(element).toHaveFocus();
}

describe('Sidebar', () => {
  it('muestra la navegación «Principal» con las cuatro áreas en orden, cada una hacia su ruta del servicio', () => {
    renderSidebar();

    const links = within(primaryNav()).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Cuadrantes', `/${S1}/cuadrantes`],
      ['Plantilla', `/${S1}/plantilla`],
      ['Equidad', `/${S1}/equidad/anual`],
      ['Servicio', `/${S1}/servicio/perfiles`],
    ]);
    for (const link of links) {
      expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('conserva en los enlaces el servicio de la URL', () => {
    renderSidebar(`/${S2}/plantilla`);

    expect(screen.getByRole('link', { name: 'Equidad' })).toHaveAttribute(
      'href',
      `/${S2}/equidad/anual`,
    );
  });

  it.each([
    { route: `/${S1}/cuadrantes`, active: ['Cuadrantes'], why: 'en su área' },
    { route: `/${S1}/servicio/guardias`, active: ['Servicio'], why: 'en una pestaña' },
    { route: `/${S1}/plantilla/7/contrato`, active: ['Plantilla'], why: 'con una ficha abierta' },
    { route: `/${S1}/otra-cosa`, active: [], why: 'en una ruta que no es una vista' },
  ])('marca con aria-current="page" solo $active en $route ($why)', ({ route, active }) => {
    renderSidebar(route);

    expect(currentAreas()).toEqual(active);
    for (const name of active) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    }
  });

  it('lleva a la Plantilla del servicio y la marca como activa cuando se pulsa «Plantilla»', async () => {
    const user = userEvent.setup();
    renderSidebar();

    await user.click(screen.getByRole('link', { name: 'Plantilla' }));

    expect(currentPath()).toBe(`/${S1}/plantilla`);
    expect(currentAreas()).toEqual(['Plantilla']);
  });

  it('muestra el logo como enlace «Turnix» a los Cuadrantes del servicio', async () => {
    const user = userEvent.setup();
    renderSidebar(`/${S1}/servicio/calendario`);

    const logo = screen.getByRole('link', { name: 'Turnix' });
    expect(logo).toHaveAttribute('href', `/${S1}/cuadrantes`);
    expect(within(logo).getByRole('img', { name: 'Turnix' })).toBeInTheDocument();
    expect(logo.querySelectorAll('img')).toHaveLength(2);

    await user.click(logo);

    expect(currentPath()).toBe(`/${S1}/cuadrantes`);
  });

  it('pasa de «Plegar menú» (aria-expanded="true") a «Desplegar menú» (aria-expanded="false") al pulsarlo, y vuelve', async () => {
    const user = userEvent.setup();
    renderSidebar();
    const toggle = screen.getByRole('button', { name: 'Plegar menú' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(toggle);

    expect(toggle).toHaveAccessibleName('Desplegar menú');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Plegar menú' })).not.toBeInTheDocument();

    await user.click(toggle);

    expect(toggle).toHaveAccessibleName('Plegar menú');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('conserva el nombre accesible de los cuatro enlaces y del logo, que queda en el símbolo, con el menú plegado', async () => {
    const user = userEvent.setup();
    renderSidebar();

    await user.click(screen.getByRole('button', { name: 'Plegar menú' }));

    const links = within(primaryNav()).getAllByRole('link');
    expect(links).toHaveLength(4);
    links.forEach((link, index) => {
      expect(link).toHaveAccessibleName(AREAS[index]);
    });
    const logo = screen.getByRole('link', { name: 'Turnix' });
    expect(logo).toHaveAttribute('href', `/${S1}/cuadrantes`);
    expect(logo.querySelectorAll('img')).toHaveLength(1);
  });

  it('muestra un tooltip «Equidad» cuando el foco llega a su enlace con el menú plegado', async () => {
    const user = userEvent.setup();
    renderSidebar();
    await user.click(screen.getByRole('button', { name: 'Plegar menú' }));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    await tabTo(user, screen.getByRole('link', { name: 'Equidad' }));

    expect(await screen.findByRole('tooltip')).toHaveTextContent('Equidad');
    // El nombre se pinta dentro del menú lateral: todo el contenido queda en una región.
    expect(screen.getByRole('complementary')).toContainElement(screen.getByRole('tooltip'));
  });

  it('llega con el tabulador a «Servicio» y navega con Intro con el menú plegado', async () => {
    const user = userEvent.setup();
    renderSidebar();
    await user.click(screen.getByRole('button', { name: 'Plegar menú' }));

    await tabTo(user, screen.getByRole('link', { name: 'Servicio' }));
    await user.keyboard('{Enter}');

    expect(currentPath()).toBe(`/${S1}/servicio/perfiles`);
  });

  it('no muestra ningún tooltip cuando el foco llega a un enlace con el menú desplegado', async () => {
    const user = userEvent.setup();
    renderSidebar();

    await tabTo(user, screen.getByRole('link', { name: 'Equidad' }));

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('arranca plegado cuando se vuelve a montar tras plegarlo, también en otro servicio', async () => {
    const user = userEvent.setup();
    const first = renderSidebar();
    await user.click(screen.getByRole('button', { name: 'Plegar menú' }));
    first.unmount();

    renderSidebar(`/${S2}/cuadrantes`);

    expect(screen.getByRole('button', { name: 'Desplegar menú' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});
