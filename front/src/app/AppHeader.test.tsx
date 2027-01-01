import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ME_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { AppHeader } from './AppHeader';
import { AppRoutes } from './AppRoutes';

function meOf(name: string, email: string) {
  return { name, email, is_super_admin: false };
}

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

  it('muestra «Hola, Ana García» y «Cerrar sesión» cuando hay sesión y /me responde', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.json(meOf('Ana García', 'ana@example.com'))));

    renderWithProviders(<AppHeader />);

    const banner = screen.getByRole('banner');
    expect(await within(banner).findByText('Hola, Ana García')).toHaveAttribute(
      'title',
      'Hola, Ana García',
    );
    expect(within(banner).getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
  });

  it('no muestra saludo mientras /me carga', () => {
    server.use(http.get(ME_URL, () => new Promise<Response>(() => undefined)));

    renderWithProviders(<AppHeader />);

    expect(screen.queryByText(/Hola,/)).not.toBeInTheDocument();
  });

  it('no muestra la zona de usuario sin sesión y el logo sigue enlazando a la portada', () => {
    renderWithProviders(<AppHeader />, { auth: { status: 'signedOut' } });

    const banner = screen.getByRole('banner');
    expect(within(banner).queryByRole('button')).not.toBeInTheDocument();
    expect(within(banner).queryByText(/Hola,/)).not.toBeInTheDocument();
    expect(within(banner).getByRole('link', { name: 'Turnix' })).toHaveAttribute('href', '/');
  });

  it('cierra la sesión y muestra el inicio de sesión cuando se pulsa «Cerrar sesión»', async () => {
    const user = userEvent.setup();
    const { gateway } = renderWithProviders(<AppRoutes />, { route: '/catalogo-ui' });
    await screen.findByText('Hola, Ana García');

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(gateway.signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Accede a Turnix' })).toBeInTheDocument();
    expect(screen.queryByText(/Hola,/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sesión ha caducado/)).not.toBeInTheDocument();
  });

  it('muestra «Hola, Luis Pérez» y nunca «Ana García» cuando entra otro usuario tras cerrar sesión', async () => {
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
    const { gateway } = renderWithProviders(<AppRoutes />);
    await screen.findByText('Hola, Ana García');
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    me = meOf('Luis Pérez', 'luis.perez@example.com');
    gateway.signInUser = { uid: 'uid-luis-perez' };
    await user.type(screen.getByLabelText('Email'), 'luis.perez@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'secreto-de-prueba');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.queryByText(/Ana García/)).not.toBeInTheDocument();
    releaseLuis();
    expect(await screen.findByText('Hola, Luis Pérez')).toBeInTheDocument();
    expect(screen.queryByText(/Ana García/)).not.toBeInTheDocument();
  });

  it('muestra el aviso con «Reintentar» que vuelve a pedir /me cuando responde 500, y la sesión sigue', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(ME_URL, () => {
        calls += 1;
        return HttpResponse.json({ status: 500 }, { status: 500 });
      }),
    );
    renderWithProviders(<AppRoutes />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se han podido cargar tus datos.',
    );
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => {
      expect(calls).toBe(2);
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
    expect(screen.queryByText(/Hola,/)).not.toBeInTheDocument();
  });

  it('muestra el aviso con «Reintentar» cuando /me falla por la red', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.error()));

    renderWithProviders(<AppRoutes />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se han podido cargar tus datos.',
    );
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
