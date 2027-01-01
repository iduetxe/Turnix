import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PING_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { StatusPage } from './StatusPage';

describe('StatusPage', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('muestra el encabezado Turnix y el entorno dev cuando VITE_APP_ENV es dev', () => {
    vi.stubEnv('VITE_APP_ENV', 'dev');

    renderWithProviders(<StatusPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByText('Entorno: dev')).toBeInTheDocument();
  });

  it('muestra el entorno local cuando VITE_APP_ENV no está configurada', () => {
    vi.stubEnv('VITE_APP_ENV', undefined);

    renderWithProviders(<StatusPage />);

    expect(screen.getByText('Entorno: local')).toBeInTheDocument();
  });

  it('muestra el estado del API junto al título y el entorno cuando el API responde', async () => {
    vi.stubEnv('VITE_APP_ENV', 'dev');
    server.use(
      http.get(PING_URL, () => HttpResponse.json({ message: 'pong', version: '3f2c1ab' })),
    );

    renderWithProviders(<StatusPage />);

    expect(await screen.findByText('API: pong (versión 3f2c1ab)')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByText('Entorno: dev')).toBeInTheDocument();
  });

  it('sigue mostrando el título y el entorno cuando el API falla', async () => {
    vi.stubEnv('VITE_APP_ENV', 'dev');
    server.use(http.get(PING_URL, () => HttpResponse.json({ detail: 'error' }, { status: 500 })));

    renderWithProviders(<StatusPage />);

    expect(await screen.findByText('No se pudo conectar con el API')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByText('Entorno: dev')).toBeInTheDocument();
  });
});
