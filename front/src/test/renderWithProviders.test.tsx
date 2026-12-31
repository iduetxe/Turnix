import { useQueryClient } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from './renderWithProviders';

function Probe() {
  const { t } = useTranslation();
  const location = useLocation();
  const queryClient = useQueryClient();
  const retry = queryClient.getDefaultOptions().queries?.retry;

  return (
    <>
      <h1>{t('app.title')}</h1>
      <p>{`ruta: ${location.pathname}`}</p>
      <p>{`reintentos: ${String(retry)}`}</p>
    </>
  );
}

describe('renderWithProviders', () => {
  it('monta i18n, el router en la ruta indicada y un QueryClient sin reintentos', () => {
    renderWithProviders(<Probe />, { route: '/periodos/2027' });

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
    expect(screen.getByText('ruta: /periodos/2027')).toBeInTheDocument();
    expect(screen.getByText('reintentos: false')).toBeInTheDocument();
  });

  it('usa la ruta / cuando no se indica ninguna', () => {
    renderWithProviders(<Probe />);

    expect(screen.getByText('ruta: /')).toBeInTheDocument();
  });

  it('crea un QueryClient nuevo en cada render', () => {
    const first = renderWithProviders(<Probe />);
    first.unmount();
    const second = renderWithProviders(<Probe />);

    expect(second.queryClient).not.toBe(first.queryClient);
  });
});
