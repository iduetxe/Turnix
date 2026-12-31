import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import '@/i18n';
import { Field } from './Field';
import { Input } from './Input';
import { Select } from './Select';
import { Textarea } from './Textarea';

describe('Field', () => {
  it('asocia la etiqueta al control y le da el foco cuando se pulsa la etiqueta', async () => {
    const user = userEvent.setup();
    render(<Field label="Nombre del servicio">{(control) => <Input {...control} />}</Field>);

    await user.click(screen.getByText('Nombre del servicio'));

    expect(screen.getByLabelText('Nombre del servicio')).toHaveFocus();
  });

  it('incluye la ayuda en la descripción accesible cuando tiene hint', () => {
    render(
      <Field label="Temporada" hint="Afecta a la dotación de fin de semana">
        {(control) => (
          <Select {...control}>
            <option value="normal">Actividad normal</option>
          </Select>
        )}
      </Field>,
    );

    expect(screen.getByRole('combobox', { name: 'Temporada' })).toHaveAccessibleDescription(
      'Afecta a la dotación de fin de semana',
    );
  });

  it('marca el control como inválido y muestra el error cuando tiene error', () => {
    render(
      <Field
        label="Motivo"
        hint="Explica brevemente la petición"
        error="Indica el motivo de la petición"
      >
        {(control) => <Textarea {...control} />}
      </Field>,
    );

    const textarea = screen.getByRole('textbox', { name: 'Motivo' });
    expect(textarea).toHaveAttribute('aria-invalid', 'true');
    expect(textarea).toHaveAccessibleDescription(
      'Explica brevemente la petición Indica el motivo de la petición',
    );
    expect(screen.getByText('Indica el motivo de la petición')).toBeVisible();
    expect(screen.getByText('Indica el motivo de la petición')).toHaveClass('text-danger');
  });

  it('indica «(obligatorio)» en la etiqueta y marca required cuando es obligatorio', () => {
    render(
      <Field label="Correo electrónico" required>
        {(control) => <Input type="email" {...control} />}
      </Field>,
    );

    const input = screen.getByRole('textbox', { name: 'Correo electrónico (obligatorio)' });
    expect(input).toBeRequired();
  });

  it('no añade aria-describedby ni aria-invalid cuando no tiene hint ni error', () => {
    render(<Field label="Nombre">{(control) => <Input {...control} />}</Field>);

    const input = screen.getByRole('textbox', { name: 'Nombre' });
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toBeRequired();
  });

  it('genera ids distintos cuando hay varios campos', () => {
    render(
      <>
        <Field label="Nombre">{(control) => <Input {...control} />}</Field>
        <Field label="Apellidos">{(control) => <Input {...control} />}</Field>
      </>,
    );

    expect(screen.getByLabelText('Nombre').id).not.toBe(screen.getByLabelText('Apellidos').id);
  });
});
