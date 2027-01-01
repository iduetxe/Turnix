import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { AppProviders } from './AppProviders';
import { AppRouter } from './AppRouter';

// Sin Firebase real: el adaptador se sustituye por el doble con la sesión iniciada.
vi.mock('@/auth/firebaseAuthGateway', async () => {
  const { FakeAuthGateway, TEST_USER } = await import('@/test/FakeAuthGateway');
  return { createFirebaseAuthGateway: () => new FakeAuthGateway({ user: TEST_USER }) };
});

describe('AppRouter', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('lleva de / a los Cuadrantes del servicio de ejemplo con el router del navegador', async () => {
    vi.stubEnv('VITE_FIREBASE_AUTH_EMULATOR_URL', 'http://127.0.0.1:9099');
    window.history.pushState({}, '', '/');

    render(
      <AppProviders>
        <AppRouter />
      </AppProviders>,
    );

    expect(await screen.findByText('En progreso')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/00000000-0000-4000-8000-000000000001/cuadrantes');
  });
});
