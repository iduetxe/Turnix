import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Navigate, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { ServiceSummary } from '@/api/services';
import { LoginPage } from '@/features/auth/LoginPage';
import { CurrentServiceFromUrl } from '@/test/CurrentServiceFromUrl';
import { LocationProbe, currentPath } from '@/test/LocationProbe';
import { ME_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { EMERGENCY, PEDIATRICS, S1, S2 } from '@/test/services';
import { RequireSession } from './RequireSession';
import { UserMenu } from './UserMenu';

function meOf(name: string, email: string) {
  return { name, email, is_super_admin: false };
}

function renderUserMenu({
  route = `/${S1}/cuadrantes`,
  services = [PEDIATRICS],
}: { route?: string; services?: ServiceSummary[] } = {}) {
  return renderWithProviders(
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireSession />}>
          <Route index element={<Navigate replace to={`/${S1}/cuadrantes`} />} />
          <Route
            path="/:serviceId/*"
            element={
              <CurrentServiceFromUrl>
                <UserMenu />
              </CurrentServiceFromUrl>
            }
          />
        </Route>
      </Routes>
      <LocationProbe />
    </>,
    { route, services },
  );
}

function trigger(): HTMLElement {
  return screen.getByRole('button', { name: /Pediatría/ });
}

describe('UserMenu (bloque de la barra superior)', () => {
  it('muestra el Servicio, el nombre y las iniciales, y los incluye en su nombre accesible', async () => {
    renderUserMenu();

    const button = trigger();
    expect(await within(button).findByText('Ana García')).toBeInTheDocument();
    expect(within(button).getByText('Pediatría')).toBeInTheDocument();
    expect(within(button).getByText('AG')).toBeInTheDocument();
    expect(button).toHaveAccessibleName(/Pediatría/);
    expect(button).toHaveAccessibleName(/Ana García/);
    // El nombre accesible sale del texto del botón, así que todo lo que se ve (también las
    // iniciales, lo único visible en móvil) forma parte de él (WCAG 2.5.3).
    expect(button).not.toHaveAttribute('aria-label');
    expect(button).toHaveAccessibleName('Pediatría Ana García AG');
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('no muestra nombre ni iniciales mientras /me carga, y el menú ya ofrece «Cerrar sesión»', async () => {
    const user = userEvent.setup();
    server.use(http.get(ME_URL, () => new Promise<Response>(() => undefined)));
    renderUserMenu();

    const button = trigger();
    expect(within(button).getByText('Pediatría')).toBeInTheDocument();
    expect(screen.queryByText(/Ana García/)).not.toBeInTheDocument();
    expect(screen.queryByText('AG')).not.toBeInTheDocument();
    expect(button).toHaveAccessibleName('Pediatría');

    await user.click(button);

    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Cerrar sesión' })).toBeInTheDocument();
    expect(within(menu).getByText('Pediatría')).toBeInTheDocument();
  });

  it('abre un menú con el Servicio, el nombre y «Cerrar sesión» cuando se pulsa', async () => {
    const user = userEvent.setup();
    renderUserMenu();
    await screen.findByText('Ana García');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(trigger());

    const menu = screen.getByRole('menu');
    expect(within(menu).getByText('Pediatría')).toBeInTheDocument();
    expect(within(menu).getByText('Ana García')).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Cerrar sesión' })).toBeInTheDocument();
  });

  it('se abre con Intro y se cierra con Escape devolviendo el foco al bloque', async () => {
    const user = userEvent.setup();
    renderUserMenu();
    await screen.findByText('Ana García');
    const button = trigger();
    button.focus();

    await user.keyboard('{Enter}');

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('menu')).toContainElement(document.activeElement as HTMLElement);

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(button).toHaveFocus();
    });
  });
});

describe('UserMenu (cambio de servicio)', () => {
  it('ofrece «Cambiar de servicio» con el actual marcado y conserva área y pestaña al elegir otro', async () => {
    const user = userEvent.setup();
    renderUserMenu({ route: `/${S1}/servicio/guardias`, services: [PEDIATRICS, EMERGENCY] });

    await user.click(trigger());

    const group = within(screen.getByRole('menu')).getByRole('group', {
      name: 'Cambiar de servicio',
    });
    const options = within(group).getAllByRole('menuitemradio');
    expect(
      options.map((option) => [option.textContent, option.getAttribute('aria-checked')]),
    ).toEqual([
      ['Pediatría', 'true'],
      ['Urgencias', 'false'],
    ]);

    await user.click(within(group).getByRole('menuitemradio', { name: 'Urgencias' }));

    expect(currentPath()).toBe(`/${S2}/servicio/guardias`);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Urgencias/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pediatría/ })).not.toBeInTheDocument();
  });

  it('va al área de la ficha, sin ficha abierta, cuando se cambia de servicio desde una ficha', async () => {
    const user = userEvent.setup();
    renderUserMenu({ route: `/${S1}/plantilla/7/contrato`, services: [PEDIATRICS, EMERGENCY] });

    await user.click(trigger());
    await user.click(screen.getByRole('menuitemradio', { name: 'Urgencias' }));

    expect(currentPath()).toBe(`/${S2}/plantilla`);
  });

  it('no cambia de ruta cuando se elige el servicio en el que ya se está', async () => {
    const user = userEvent.setup();
    renderUserMenu({ route: `/${S1}/servicio/guardias`, services: [PEDIATRICS, EMERGENCY] });

    await user.click(trigger());
    await user.click(screen.getByRole('menuitemradio', { name: 'Pediatría' }));

    expect(currentPath()).toBe(`/${S1}/servicio/guardias`);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('no ofrece «Cambiar de servicio» cuando solo tiene acceso a un servicio', async () => {
    const user = userEvent.setup();
    renderUserMenu({ services: [PEDIATRICS] });

    await user.click(trigger());

    const menu = screen.getByRole('menu');
    expect(within(menu).queryByRole('group')).not.toBeInTheDocument();
    expect(within(menu).queryByText('Cambiar de servicio')).not.toBeInTheDocument();
    expect(within(menu).queryByRole('menuitemradio')).not.toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Cerrar sesión' })).toBeInTheDocument();
  });

  it('lista los treinta servicios y mantiene «Cerrar sesión» cuando tiene acceso a treinta', async () => {
    const user = userEvent.setup();
    const others = Array.from({ length: 29 }, (_, index) => ({
      id: `33333333-3333-4333-8333-${String(index).padStart(12, '0')}`,
      name: `Servicio ${String(index + 2)}`,
    }));
    renderUserMenu({ services: [PEDIATRICS, ...others] });

    await user.click(trigger());

    const menu = screen.getByRole('menu');
    const options = within(menu).getAllByRole('menuitemradio');
    expect(options).toHaveLength(30);
    expect(options.at(-1)).toHaveTextContent('Servicio 30');
    expect(within(menu).getByRole('menuitem', { name: 'Cerrar sesión' })).toBeInTheDocument();
  });
});

describe('UserMenu (cierre de sesión)', () => {
  it('cierra la sesión y muestra el inicio de sesión cuando se elige «Cerrar sesión»', async () => {
    const user = userEvent.setup();
    const { gateway } = renderUserMenu();
    await screen.findByText('Ana García');

    await user.click(trigger());
    await user.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }));

    expect(gateway.signOut).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Accede a Turnix' }),
    ).toBeInTheDocument();
    expect(currentPath()).toBe('/login');
    expect(screen.queryByText(/Ana García/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sesión ha caducado/)).not.toBeInTheDocument();
  });

  it('muestra «Luis Pérez» y nunca «Ana García» cuando entra otro usuario tras cerrar sesión', async () => {
    const user = userEvent.setup();
    let me = meOf('Ana García', 'ana.garcia@example.com');
    let releaseLuis: () => void = () => undefined;
    const luisReady = new Promise<void>((resolve) => {
      releaseLuis = resolve;
    });
    server.use(
      http.get(ME_URL, async () => {
        if (me.name === 'Luis Pérez') {
          await luisReady;
        }
        return HttpResponse.json(me);
      }),
    );
    const { gateway } = renderUserMenu();
    await screen.findByText('Ana García');
    await user.click(trigger());
    await user.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }));

    me = meOf('Luis Pérez', 'luis.perez@example.com');
    gateway.signInUser = { uid: 'uid-luis-perez' };
    await user.type(await screen.findByLabelText('Email'), 'luis.perez@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'secreto-de-prueba');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    const button = await screen.findByRole('button', { name: /Pediatría/ });
    expect(screen.queryByText(/Ana García/)).not.toBeInTheDocument();
    expect(screen.queryByText('AG')).not.toBeInTheDocument();
    releaseLuis();
    expect(await within(button).findByText('Luis Pérez')).toBeInTheDocument();
    expect(within(button).getByText('LP')).toBeInTheDocument();
    expect(screen.queryByText(/Ana García/)).not.toBeInTheDocument();
  });

  it('no muestra nombre y «Cerrar sesión» sigue funcionando cuando /me responde 500', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(ME_URL, () => {
        calls += 1;
        return HttpResponse.json({ status: 500 }, { status: 500 });
      }),
    );
    const { gateway } = renderUserMenu();
    await waitFor(() => {
      expect(calls).toBeGreaterThan(0);
    });

    const button = trigger();
    expect(screen.queryByText(/Ana García/)).not.toBeInTheDocument();
    expect(within(button).getByText('Pediatría')).toBeInTheDocument();

    await user.click(button);
    await user.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }));

    expect(gateway.signOut).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Accede a Turnix' }),
    ).toBeInTheDocument();
  });
});
