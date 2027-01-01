import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { PING_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ApiStatus } from './ApiStatus';

describe('ApiStatus', () => {
  it('muestra «Comprobando conexión con el API…» cuando el API aún no ha respondido', () => {
    server.use(http.get(PING_URL, () => new Promise<Response>(() => undefined)));

    renderWithProviders(<ApiStatus />);

    expect(screen.getByRole('status')).toHaveTextContent('Comprobando conexión con el API…');
  });

  it('muestra la versión cuando el API responde pong', async () => {
    server.use(
      http.get(PING_URL, () => HttpResponse.json({ message: 'pong', version: '3f2c1ab' })),
    );

    renderWithProviders(<ApiStatus />);

    expect(await screen.findByText('API: pong (versión 3f2c1ab)')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('API: pong (versión 3f2c1ab)');
  });

  it('muestra «No se pudo conectar con el API» cuando el API responde 500', async () => {
    server.use(http.get(PING_URL, () => HttpResponse.json({ detail: 'error' }, { status: 500 })));

    renderWithProviders(<ApiStatus />);

    expect(await screen.findByText('No se pudo conectar con el API')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('No se pudo conectar con el API');
  });

  it('muestra «No se pudo conectar con el API» cuando falla la red', async () => {
    server.use(http.get(PING_URL, () => HttpResponse.error()));

    renderWithProviders(<ApiStatus />);

    expect(await screen.findByText('No se pudo conectar con el API')).toBeInTheDocument();
  });
});
