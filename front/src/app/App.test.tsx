import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { App } from './App';

vi.mock('../lib/api', () => ({ fetchPing: vi.fn(() => new Promise(() => undefined)) }));

describe('App', () => {
  it('fija el título del documento con Turnix cuando se monta', () => {
    document.title = '';

    render(<App />);

    expect(document.title).toContain('Turnix');
    expect(screen.getByRole('main')).toBeInTheDocument();
  });
});
