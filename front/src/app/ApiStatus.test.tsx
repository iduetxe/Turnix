import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import { fetchPing } from '../lib/api';
import { ApiStatus } from './ApiStatus';

vi.mock('../lib/api', () => ({ fetchPing: vi.fn() }));

const fetchPingMock = vi.mocked(fetchPing);

describe('ApiStatus', () => {
  afterEach(() => {
    fetchPingMock.mockReset();
  });

  it('muestra «Comprobando conexión con el API…» cuando el API aún no ha respondido', () => {
    fetchPingMock.mockReturnValue(new Promise(() => undefined));

    render(<ApiStatus />);

    expect(screen.getByRole('status')).toHaveTextContent('Comprobando conexión con el API…');
  });

  it('muestra la versión cuando el API responde pong', async () => {
    fetchPingMock.mockResolvedValue({ message: 'pong', version: '3f2c1ab' });

    render(<ApiStatus />);

    expect(await screen.findByText('API: pong (versión 3f2c1ab)')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('API: pong (versión 3f2c1ab)');
  });

  it('muestra «No se pudo conectar con el API» cuando la llamada falla', async () => {
    fetchPingMock.mockRejectedValue(new Error('Failed to fetch'));

    render(<ApiStatus />);

    expect(await screen.findByText('No se pudo conectar con el API')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('No se pudo conectar con el API');
  });

  it('llama al API una sola vez y cancela la petición cuando se desmonta', () => {
    fetchPingMock.mockReturnValue(new Promise(() => undefined));

    const { unmount } = render(<ApiStatus />);
    unmount();

    expect(fetchPingMock).toHaveBeenCalledTimes(1);
    expect(fetchPingMock.mock.calls[0]?.[0]?.aborted).toBe(true);
  });
});
