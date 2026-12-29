import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../i18n';
import { App } from './App';

describe('App', () => {
  it('fija el título del documento con Turnix cuando se monta', () => {
    document.title = '';

    render(<App />);

    expect(document.title).toContain('Turnix');
    expect(screen.getByRole('main')).toBeInTheDocument();
  });
});
