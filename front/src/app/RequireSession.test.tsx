import { act, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createApiClient } from '@/api/client';
import { FakeAuthGateway, TEST_USER } from '@/test/FakeAuthGateway';
import { ME_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderWithProviders, type AuthOption } from '@/test/renderWithProviders';
import { RequireSession } from './RequireSession';

/** Muestra lo que la guarda deja en el `state` del router al llevar al inicio de sesión. */
function LoginProbe() {
  const location = useLocation();
  return <p>{`login state=${JSON.stringify(location.state)}`}</p>;
}

function renderGuard(auth: AuthOption, route = '/privada?x=1') {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginProbe />} />
      <Route element={<RequireSession />}>
        <Route path="/privada" element={<p>contenido protegido</p>} />
      </Route>
    </Routes>,
    { route, auth },
  );
}

describe('RequireSession', () => {
  it('muestra «Cargando…» en role="status" y ni el login ni el contenido mientras se resuelve la sesión', () => {
    renderGuard({ status: 'loading' });

    expect(screen.getByRole('status')).toHaveTextContent('Cargando…');
    expect(screen.queryByText('contenido protegido')).not.toBeInTheDocument();
    expect(screen.queryByText(/login state/)).not.toBeInTheDocument();
  });

  it('lleva al inicio de sesión con la ruta pedida en el state cuando no hay sesión', () => {
    renderGuard({ status: 'signedOut' });

    expect(screen.queryByText('contenido protegido')).not.toBeInTheDocument();
    const text = screen.getByText(/login state/).textContent;
    expect(text).toContain('"pathname":"/privada"');
    expect(text).toContain('"search":"?x=1"');
    expect(text).not.toContain('expired');
  });

  it('lleva al inicio de sesión con reason expired cuando la sesión caduca por un 401', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.json({ status: 401 }, { status: 401 })));
    renderGuard({ status: 'signedIn' });
    expect(screen.getByText('contenido protegido')).toBeInTheDocument();

    await act(async () => {
      await createApiClient().GET('/api/v1/me');
    });

    expect(await screen.findByText(/"reason":"expired"/)).toBeInTheDocument();
  });

  it('muestra «Acceso no autorizado» en lugar del contenido cuando el back responde 403', async () => {
    server.use(http.get(ME_URL, () => HttpResponse.json({ status: 403 }, { status: 403 })));
    renderGuard({ gateway: new FakeAuthGateway({ user: TEST_USER }) });

    await act(async () => {
      await createApiClient().GET('/api/v1/me');
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Acceso no autorizado' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('contenido protegido')).not.toBeInTheDocument();
  });

  it('muestra el contenido cuando hay sesión', () => {
    renderGuard({ status: 'signedIn' });

    expect(screen.getByText('contenido protegido')).toBeInTheDocument();
  });
});
