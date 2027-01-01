import { useQueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSession } from '@/auth/useSession';
import '@/i18n';
import { AppProviders } from './AppProviders';

const mocks = vi.hoisted(() => ({ createFirebaseAuthGateway: vi.fn() }));

vi.mock('@/auth/firebaseAuthGateway', () => ({
  createFirebaseAuthGateway: mocks.createFirebaseAuthGateway,
}));

function Probe() {
  const queryClient = useQueryClient();
  const { session } = useSession();
  return (
    <>
      <p>{`retry: ${String(queryClient.getDefaultOptions().queries?.retry)}`}</p>
      <p>{`sesión: ${session.status}`}</p>
    </>
  );
}

function stubFirebaseEnv(values: Record<string, string>): void {
  for (const name of [
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_AUTH_EMULATOR_URL',
  ]) {
    vi.stubEnv(name, values[name] ?? '');
  }
}

describe('AppProviders', () => {
  beforeEach(async () => {
    const { FakeAuthGateway, TEST_USER } = await import('@/test/FakeAuthGateway');
    mocks.createFirebaseAuthGateway.mockImplementation(
      () => new FakeAuthGateway({ user: TEST_USER }),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('crea el gateway con la configuración y monta los hijos con QueryClient y sesión cuando la configuración está completa', () => {
    stubFirebaseEnv({
      VITE_FIREBASE_API_KEY: 'clave-web-ficticia',
      VITE_FIREBASE_AUTH_DOMAIN: 'turnix-dev-example.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'turnix-dev-example',
    });

    render(
      <AppProviders>
        <Probe />
      </AppProviders>,
    );

    expect(mocks.createFirebaseAuthGateway).toHaveBeenCalledTimes(1);
    expect(mocks.createFirebaseAuthGateway).toHaveBeenCalledWith({
      apiKey: 'clave-web-ficticia',
      authDomain: 'turnix-dev-example.firebaseapp.com',
      projectId: 'turnix-dev-example',
    });
    expect(screen.getByText('retry: 1')).toBeInTheDocument();
    expect(screen.getByText('sesión: signedIn')).toBeInTheDocument();
  });

  it('pasa la URL del emulador al gateway cuando está configurada', () => {
    stubFirebaseEnv({ VITE_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099' });

    render(
      <AppProviders>
        <Probe />
      </AppProviders>,
    );

    expect(mocks.createFirebaseAuthGateway).toHaveBeenCalledWith({
      apiKey: 'demo-api-key',
      authDomain: 'localhost',
      projectId: 'demo-turnix',
      emulatorUrl: 'http://127.0.0.1:9099',
    });
  });

  it('no crea el gateway y muestra «La aplicación no está configurada» cuando falta la configuración', () => {
    stubFirebaseEnv({});

    render(
      <AppProviders>
        <Probe />
      </AppProviders>,
    );

    expect(mocks.createFirebaseAuthGateway).not.toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { level: 1, name: 'La aplicación no está configurada' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/sesión:/)).not.toBeInTheDocument();
  });
});
