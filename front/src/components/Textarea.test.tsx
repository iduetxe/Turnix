import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { Textarea } from './Textarea';

describe('Textarea', () => {
  it('cambia su valor cuando el usuario escribe', async () => {
    const user = userEvent.setup();
    render(<Textarea aria-label="Motivo" />);
    const textarea = screen.getByRole('textbox', { name: 'Motivo' });

    await user.type(textarea, 'Vacaciones');

    expect(textarea).toHaveValue('Vacaciones');
  });

  it('reenvía ref al elemento textarea', () => {
    const ref = createRef<HTMLTextAreaElement>();

    render(<Textarea ref={ref} aria-label="Motivo" />);

    expect(ref.current).toBe(screen.getByRole('textbox'));
  });

  it('usa el borde de error cuando aria-invalid es true', () => {
    render(<Textarea aria-label="Motivo" aria-invalid="true" />);

    const textarea = screen.getByRole('textbox');
    expect(textarea).toBeInvalid();
    expect(textarea).toHaveClass('border-control-border', 'aria-invalid:border-danger-border');
  });

  it('no se puede editar cuando está deshabilitado', async () => {
    const user = userEvent.setup();
    render(<Textarea aria-label="Motivo" disabled />);
    const textarea = screen.getByRole('textbox');

    await user.type(textarea, 'abc');

    expect(textarea).toHaveValue('');
    expect(textarea).not.toHaveFocus();
  });
});
