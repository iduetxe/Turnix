import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, type FormEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('ejecuta onClick con clic, Enter y Espacio cuando se encuentra por rol y nombre', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Generar cuadrante</Button>);
    const button = screen.getByRole('button', { name: 'Generar cuadrante' });

    await user.click(button);
    await user.keyboard('{Enter}');
    await user.keyboard(' ');

    expect(button).toHaveFocus();
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it('no envía el formulario cuando no tiene type', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: FormEvent) => {
      event.preventDefault();
    });
    render(
      <form onSubmit={onSubmit}>
        <Button>Generar cuadrante</Button>
      </form>,
    );

    await user.click(screen.getByRole('button', { name: 'Generar cuadrante' }));

    expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('envía el formulario cuando tiene type="submit"', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: FormEvent) => {
      event.preventDefault();
    });
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit">Guardar</Button>
      </form>,
    );

    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('no ejecuta onClick cuando está deshabilitado', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button onClick={onClick} disabled>
        Publicar
      </Button>,
    );

    await user.click(screen.getByRole('button', { name: 'Publicar' }));

    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByRole('button')).toHaveClass('disabled:opacity-60');
    expect(onClick).not.toHaveBeenCalled();
  });

  it('es primary y md cuando no se indica variant ni size', () => {
    render(<Button>Aceptar</Button>);

    const button = screen.getByRole('button');
    expect(button).toHaveClass('bg-abyss', 'text-white', 'h-10');
  });

  it.each([
    ['primary', 'bg-abyss'],
    ['secondary', 'bg-turnix-blue'],
    ['outline', 'border-control-border'],
    ['danger', 'bg-danger'],
  ] as const)('aplica la clase de la variante %s', (variant, className) => {
    render(<Button variant={variant}>Acción</Button>);

    expect(screen.getByRole('button')).toHaveClass(className);
  });

  it.each([
    ['sm', 'h-8'],
    ['md', 'h-10'],
  ] as const)('aplica la clase del tamaño %s', (size, className) => {
    render(<Button size={size}>Acción</Button>);

    expect(screen.getByRole('button')).toHaveClass(className);
  });

  it('muestra un anillo de foco visible y conserva las clases propias', () => {
    render(<Button className="w-full">Acción</Button>);

    expect(screen.getByRole('button')).toHaveClass('focus-visible:ring-2', 'w-full');
  });

  it('reenvía ref al elemento button', () => {
    const ref = createRef<HTMLButtonElement>();

    render(<Button ref={ref}>Acción</Button>);

    expect(ref.current).toBe(screen.getByRole('button'));
  });
});
