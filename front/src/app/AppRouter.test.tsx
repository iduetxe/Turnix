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

  it('muestra la portada en / con el router del navegador', () => {
    vi.stubEnv('VITE_FIREBASE_AUTH_EMULATOR_URL', 'http://127.0.0.1:9099');
    window.history.pushState({}, '', '/');

    render(
      <AppProviders>
        <AppRouter />
      </AppProviders>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
  });
});
