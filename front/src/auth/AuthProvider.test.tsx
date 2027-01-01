import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '@/api/client';
import { FakeAuthGateway, TEST_USER } from '@/test/FakeAuthGateway';
import { ME_URL, PING_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { AuthProvider } from './AuthProvider';
import { useSession } from './useSession';

/** Muestra el estado de la sesión como texto y ofrece cerrar sesión. */
function SessionProbe() {
  const { session, signOut } = useSession();
  const text =
    session.status === 'signedIn'
      ? `signedIn forbidden=${String(session.forbidden)}`
      : session.status === 'signedOut'
        ? `signedOut reason=${session.reason ?? 'none'}`
        : 'loading';
  return (
    <>
      <p>{text}</p>
      <button type="button" onClick={() => void signOut()}>
        salir
      </button>
    </>
  );
}

function renderProvider(gateway: FakeAuthGateway) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider gateway={gateway}>
        <SessionProbe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

function respondMe(status: number) {
  server.use(
    http.get(ME_URL, () =>
      HttpResponse.json({ type: 'about:blank', title: 'error', status }, { status }),
    ),
  );
}

describe('AuthProvider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('está en loading antes de que Firebase emita la sesión', () => {
    renderProvider(new FakeAuthGateway());

    expect(screen.getByText('loading')).toBeInTheDocument();
  });

  it('pasa a signedIn sin forbidden cuando Firebase emite un usuario', () => {
    const gateway = new FakeAuthGateway();
    renderProvider(gateway);

    act(() => {
      gateway.emit(TEST_USER);
    });

    expect(screen.getByText('signedIn forbidden=false')).toBeInTheDocument();
  });

  it('pasa a signedOut sin motivo cuando Firebase emite null', () => {
    const gateway = new FakeAuthGateway();
    renderProvider(gateway);

    act(() => {
      gateway.emit(null);
    });

    expect(screen.getByText('signedOut reason=none')).toBeInTheDocument();
  });

  it('registra el token del gateway en el cliente de API cuando se monta', async () => {
    const authorizations: (string | null)[] = [];
    server.use(
      http.get(PING_URL, ({ request }) => {
        authorizations.push(request.headers.get('Authorization'));
        return HttpResponse.json({ message: 'pong', version: 'test' });
      }),
    );
    renderProvider(new FakeAuthGateway({ user: TEST_USER, token: 'token-del-gateway' }));

    await createApiClient().GET('/api/v1/ping');

    expect(authorizations).toEqual(['Bearer token-del-gateway']);
  });

  it('cierra la sesión del gateway y queda signedOut con reason expired cuando el back responde 401', async () => {
    respondMe(401);
    const gateway = new FakeAuthGateway({ user: TEST_USER });
    renderProvider(gateway);

    await act(async () => {
      await createApiClient().GET('/api/v1/me');
    });

    expect(gateway.signOut).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('signedOut reason=expired')).toBeInTheDocument();
  });

  it('no hace nada cuando el back responde 401 sin sesión iniciada', async () => {
    respondMe(401);
    const gateway = new FakeAuthGateway({ user: null });
    renderProvider(gateway);

    await act(async () => {
      await createApiClient().GET('/api/v1/me');
    });

    expect(gateway.signOut).not.toHaveBeenCalled();
    expect(screen.getByText('signedOut reason=none')).toBeInTheDocument();
  });

  it('queda signedIn con forbidden cuando el back responde 403', async () => {
    respondMe(403);
    renderProvider(new FakeAuthGateway({ user: TEST_USER }));

    await act(async () => {
      await createApiClient().GET('/api/v1/me');
    });

    expect(screen.getByText('signedIn forbidden=true')).toBeInTheDocument();
  });

  it('mantiene forbidden cuando Firebase refresca el token del mismo usuario', async () => {
    respondMe(403);
    const gateway = new FakeAuthGateway({ user: TEST_USER });
    renderProvider(gateway);
    await act(async () => {
      await createApiClient().GET('/api/v1/me');
    });

    act(() => {
      gateway.emit(TEST_USER);
    });

    expect(screen.getByText('signedIn forbidden=true')).toBeInTheDocument();
  });

  it('cierra sesión en el gateway, limpia el QueryClient y restablece forbidden cuando se llama a signOut', async () => {
    const user = userEvent.setup();
    respondMe(403);
    const gateway = new FakeAuthGateway({ user: TEST_USER });
    const { queryClient } = renderProvider(gateway);
    await act(async () => {
      await createApiClient().GET('/api/v1/me');
    });
    queryClient.setQueryData(['me'], { name: 'Ana García' });
    const clear = vi.spyOn(queryClient, 'clear');

    await user.click(screen.getByRole('button', { name: 'salir' }));

    expect(gateway.signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByText('signedOut reason=none')).toBeInTheDocument();
    await waitFor(() => {
      expect(clear).toHaveBeenCalled();
    });
    expect(queryClient.getQueryData(['me'])).toBeUndefined();

    act(() => {
      gateway.emit(TEST_USER);
    });
    expect(screen.getByText('signedIn forbidden=false')).toBeInTheDocument();
  });

  it('retira el registro del cliente de API y la suscripción cuando se desmonta', async () => {
    const authorizations: (string | null)[] = [];
    server.use(
      http.get(PING_URL, ({ request }) => {
        authorizations.push(request.headers.get('Authorization'));
        return HttpResponse.json({ message: 'pong', version: 'test' });
      }),
    );
    const gateway = new FakeAuthGateway({ user: TEST_USER });
    const { unmount } = renderProvider(gateway);

    unmount();
    await createApiClient().GET('/api/v1/ping');

    expect(authorizations).toEqual([null]);
    expect(() => {
      gateway.emit(null);
    }).not.toThrow();
  });
});

describe('useSession', () => {
  it('lanza un error cuando se usa fuera de AuthProvider', () => {
    expect(() => render(<SessionProbe />)).toThrow(/AuthProvider/);
  });
});
