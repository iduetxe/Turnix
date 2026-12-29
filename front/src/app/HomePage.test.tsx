import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import { fetchPing } from '../lib/api';
import { HomePage } from './HomePage';

vi.mock('../lib/api', () => ({ fetchPing: vi.fn() }));

const fetchPingMock = vi.mocked(fetchPing);

describe('HomePage', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    fetchPingMock.mockReset();
  });

  it('muestra el encabezado Turnix y el entorno dev cuando VITE_APP_ENV es dev', () => {
    vi.stubEnv('VITE_APP_ENV', 'dev');
    fetchPingMock.mockReturnValue(new Promise(() => undefined));

    render(<HomePage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByText('Entorno: dev')).toBeInTheDocument();
  });

  it('muestra el entorno local cuando VITE_APP_ENV no está configurada', () => {
    vi.stubEnv('VITE_APP_ENV', undefined);
    fetchPingMock.mockReturnValue(new Promise(() => undefined));

    render(<HomePage />);

    expect(screen.getByText('Entorno: local')).toBeInTheDocument();
  });

  it('muestra el estado del API junto al título y el entorno cuando el API responde', async () => {
    vi.stubEnv('VITE_APP_ENV', 'dev');
    fetchPingMock.mockResolvedValue({ message: 'pong', version: '3f2c1ab' });

    render(<HomePage />);

    expect(await screen.findByText('API: pong (versión 3f2c1ab)')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByText('Entorno: dev')).toBeInTheDocument();
  });

  it('sigue mostrando el título y el entorno cuando el API falla', async () => {
    vi.stubEnv('VITE_APP_ENV', 'dev');
    fetchPingMock.mockRejectedValue(new Error('Failed to fetch'));

    render(<HomePage />);

    expect(await screen.findByText('No se pudo conectar con el API')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByText('Entorno: dev')).toBeInTheDocument();
  });
});
