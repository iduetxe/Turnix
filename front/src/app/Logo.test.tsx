import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '@/i18n';
import { Logo } from './Logo';

describe('Logo', () => {
  it('muestra el símbolo decorativo y el nombre «Turnix» en la variante full', () => {
    const { container } = render(<Logo variant="full" />);

    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute('alt', '');
    expect(images[0]?.getAttribute('src')).toMatch(/logo-symbol.*\.svg/);
    expect(images[1]?.getAttribute('src')).toMatch(/logo-wordmark.*\.svg/);
    // El símbolo es decorativo: solo una imagen tiene nombre accesible.
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'Turnix' })).toBe(images[1]);
  });

  it('muestra una sola imagen, el símbolo, con el nombre accesible «Turnix» en la variante symbol', () => {
    const { container } = render(<Logo variant="symbol" />);

    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute('src')).toMatch(/logo-symbol.*\.svg/);
    expect(screen.getByRole('img', { name: 'Turnix' })).toBe(images[0]);
  });

  it('no incluye ningún enlace: lo pone quien lo usa', () => {
    render(<Logo variant="full" />);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
