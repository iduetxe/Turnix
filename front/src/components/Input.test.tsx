import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Input } from './Input';

function ControlledInput() {
  const [value, setValue] = useState('');
  return (
    <Input
      aria-label="Nombre del servicio"
      type="text"
      placeholder="Urgencias"
      value={value}
      onChange={(event) => {
        setValue(event.target.value);
      }}
    />
  );
}

describe('Input', () => {
  it('cambia su valor cuando el usuario escribe y conserva las props nativas', async () => {
    const user = userEvent.setup();
    render(<ControlledInput />);
    const input = screen.getByRole('textbox', { name: 'Nombre del servicio' });

    await user.type(input, 'Urgencias');

    expect(input).toHaveValue('Urgencias');
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('placeholder', 'Urgencias');
  });

  it('reenvía ref al elemento input', () => {
    const ref = createRef<HTMLInputElement>();

    render(<Input ref={ref} aria-label="Nombre" />);

    expect(ref.current).toBe(screen.getByRole('textbox'));
  });

  it('usa el borde de control y el borde de error cuando aria-invalid es true', () => {
    render(<Input aria-label="Nombre" aria-invalid="true" />);

    const input = screen.getByRole('textbox');
    expect(input).toBeInvalid();
    expect(input).toHaveClass('border-control-border', 'aria-invalid:border-danger-border');
  });

  it('no recibe foco con Tab ni texto cuando está deshabilitado', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Input aria-label="Nombre" disabled />
        <button type="button">Siguiente</button>
      </>,
    );

    await user.tab();
    await user.type(screen.getByRole('textbox'), 'abc');

    expect(screen.getByRole('textbox')).not.toHaveFocus();
    expect(screen.getByRole('button')).toHaveFocus();
    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(screen.getByRole('textbox')).toHaveClass('disabled:bg-neutral-gray');
  });
});
