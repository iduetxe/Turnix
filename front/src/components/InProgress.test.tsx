import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '@/i18n';
import { InProgress } from './InProgress';

describe('InProgress', () => {
  it('muestra «En progreso» y la frase que explica que la pantalla está en construcción', () => {
    render(<InProgress />);

    expect(screen.getByText('En progreso')).toBeInTheDocument();
    expect(screen.getByText('Estamos construyendo esta pantalla.')).toBeInTheDocument();
  });

  it('oculta el icono a los lectores de pantalla', () => {
    const { container } = render(<InProgress />);

    const icons = container.querySelectorAll('svg');
    expect(icons).toHaveLength(1);
    expect(icons[0]).toHaveAttribute('aria-hidden', 'true');
  });

  it('no pinta ningún encabezado: el título lo pone la barra superior', () => {
    render(<InProgress />);

    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});
