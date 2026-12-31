import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '@/i18n';
import { AppProviders } from './AppProviders';
import { AppRouter } from './AppRouter';

describe('AppRouter', () => {
  it('muestra la portada en / con el router del navegador', () => {
    window.history.pushState({}, '', '/');

    render(
      <AppProviders>
        <AppRouter />
      </AppProviders>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Turnix' })).toBeInTheDocument();
  });
});
