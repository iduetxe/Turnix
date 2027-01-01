import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { useNavigate, type NavigateFunction } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LocationProbe, currentPath } from '@/test/LocationProbe';
import { ME_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { EMERGENCY, PEDIATRICS, S1, S2 } from '@/test/services';
import { AppRoutes } from './AppRoutes';

function renderApp(route: string) {
  return renderWithProviders(
    <>
      <AppRoutes />
      <LocationProbe />
    </>,
    { route, services: [PEDIATRICS, EMERGENCY] },
  );
}

describe('AppShell (layout dentro de un servicio)', () => {
  it('pinta un único main con la vista, un banner con el título, el menú «Principal» y las pestañas', () => {
    renderApp(`/${S1}/servicio/perfiles`);

    const main = screen.getByRole('main');
    const banner = screen.getByRole('banner');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getAllByRole('navigation', { name: 'Principal' })).toHaveLength(1);
    expect(screen.getByRole('navigation', { name: 'Pestañas de Servicio' })).toBeInTheDocument();
    expect(within(main).getByText('En progreso')).toBeInTheDocument();
    expect(within(banner).getByRole('heading', { level: 1, name: 'Servicio' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(banner).getByRole('button', { name: /Pediatría/ })).toBeInTheDocument();
  });

  it('deja la barra superior, las pestañas y el menú fuera del main, que es la zona que se desplaza', () => {
    renderApp(`/${S1}/servicio/perfiles`);

    const main = screen.getByRole('main');
    expect(main).toHaveClass('overflow-y-auto');
    // La zona que se desplaza admite el foco: con teclado se llega a ella y se desplaza (WCAG 2.1.1).
    expect(main).toHaveAttribute('tabindex', '0');
    expect(main).not.toContainElement(screen.getByRole('banner'));
    expect(main).not.toContainElement(
      screen.getByRole('navigation', { name: 'Pestañas de Servicio' }),
    );
    expect(main).not.toContainElement(screen.getByRole('navigation', { name: 'Principal' }));
    expect(screen.getByRole('complementary')).toContainElement(
      screen.getByRole('navigation', { name: 'Principal' }),
    );
  });

  it('muestra «Página no encontrada» dentro del layout, sin pestañas y con un único encabezado de nivel 1', () => {
    renderApp(`/${S1}/otra-cosa`);

    const main = screen.getByRole('main');
    expect(
      within(main).getByRole('heading', { level: 1, name: 'Página no encontrada' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeInTheDocument();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'Principal' }))
        .getAllByRole('link')
        .filter((link) => link.hasAttribute('aria-current')),
    ).toEqual([]);
  });

  it('muestra el Servicio de la URL y el nombre del usuario en la barra superior', async () => {
    renderApp(`/${S2}/cuadrantes`);

    const block = within(screen.getByRole('banner')).getByRole('button', { name: /Urgencias/ });
    expect(await within(block).findByText('Ana García')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Cuadrantes' })).toBeInTheDocument();
  });

  it('navega con el menú lateral y actualiza el título, la entrada activa y las pestañas', async () => {
    const user = userEvent.setup();
    renderApp(`/${S1}/cuadrantes`);
    expect(screen.getAllByRole('navigation')).toHaveLength(1);

    await user.click(screen.getByRole('link', { name: 'Equidad' }));

    expect(currentPath()).toBe(`/${S1}/equidad/anual`);
    expect(screen.getByRole('heading', { level: 1, name: 'Equidad' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Equidad' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Cuadrantes' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Acumulado anual' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('muestra el aviso de /me con «Reintentar» dentro del main y vuelve a pedir /me cuando responde 500', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(ME_URL, () => {
        calls += 1;
        return HttpResponse.json({ status: 500 }, { status: 500 });
      }),
    );
    renderApp(`/${S1}/cuadrantes`);

    const main = screen.getByRole('main');
    expect(await within(main).findByRole('alert')).toHaveTextContent(
      'No se han podido cargar tus datos.',
    );
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    const callsBefore = calls;

    await user.click(within(main).getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => {
      expect(calls).toBe(callsBefore + 1);
    });
    expect(within(main).getByText('En progreso')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pediatría/ })).not.toHaveAccessibleName(
      /Ana García/,
    );
  });
});

describe('AppShell (panel móvil)', () => {
  it('abre el panel con «Abrir menú» y queda cerrado al navegar desde él', async () => {
    const user = userEvent.setup();
    renderApp(`/${S1}/cuadrantes`);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));

    const dialog = screen.getByRole('dialog', { name: 'Menú principal' });
    expect(within(dialog).getByRole('navigation', { name: 'Principal' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('link', { name: 'Equidad' }));

    expect(currentPath()).toBe(`/${S1}/equidad/anual`);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Equidad' })).toBeInTheDocument();
  });

  it('se cierra con Escape sin cambiar de ruta y devuelve el foco a «Abrir menú»', async () => {
    const user = userEvent.setup();
    renderApp(`/${S1}/servicio/guardias`);
    const opener = screen.getByRole('button', { name: 'Abrir menú' });

    await user.click(opener);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentPath()).toBe(`/${S1}/servicio/guardias`);
    await waitFor(() => {
      expect(opener).toHaveFocus();
    });
  });

  it('se cierra cuando la ruta cambia con el panel abierto (botón atrás del navegador)', async () => {
    let navigate: NavigateFunction = () => undefined;
    function NavigateCapture() {
      navigate = useNavigate();
      return null;
    }
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <AppRoutes />
        <LocationProbe />
        <NavigateCapture />
      </>,
      { route: `/${S1}/cuadrantes`, services: [PEDIATRICS] },
    );
    await user.click(screen.getByRole('link', { name: 'Plantilla' }));
    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await act(async () => {
      await navigate(-1);
    });

    expect(currentPath()).toBe(`/${S1}/cuadrantes`);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('AppShell (menú plegado)', () => {
  it('sigue plegado al volver a montar la aplicación, también en otro servicio', async () => {
    const user = userEvent.setup();
    const first = renderApp(`/${S1}/cuadrantes`);
    await user.click(screen.getByRole('button', { name: 'Plegar menú' }));
    expect(screen.getByRole('button', { name: 'Desplegar menú' })).toBeInTheDocument();
    first.unmount();

    renderApp(`/${S2}/servicio/perfiles`);

    expect(screen.getByRole('button', { name: 'Desplegar menú' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getByRole('link', { name: 'Equidad' })).toHaveAttribute(
      'href',
      `/${S2}/equidad/anual`,
    );
  });

  it('sigue plegado al cambiar de servicio desde el bloque de usuario', async () => {
    const user = userEvent.setup();
    renderApp(`/${S1}/cuadrantes`);
    await user.click(screen.getByRole('button', { name: 'Plegar menú' }));

    await user.click(screen.getByRole('button', { name: /Pediatría/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Urgencias' }));

    expect(currentPath()).toBe(`/${S2}/cuadrantes`);
    expect(screen.getByRole('button', { name: 'Desplegar menú' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Urgencias/ })).toBeInTheDocument();
  });
});
