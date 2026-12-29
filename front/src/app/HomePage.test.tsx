import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import { HomePage } from './HomePage';

describe('HomePage', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('muestra el encabezado Turnix y el entorno dev cuando VITE_APP_ENV es dev', () => {
    vi.stubEnv('VITE_APP_ENV', 'dev');

    render(<HomePage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByText('Entorno: dev')).toBeInTheDocument();
  });

  it('muestra el entorno local cuando VITE_APP_ENV no está configurada', () => {
    vi.stubEnv('VITE_APP_ENV', undefined);

    render(<HomePage />);

    expect(screen.getByText('Entorno: local')).toBeInTheDocument();
  });
});
