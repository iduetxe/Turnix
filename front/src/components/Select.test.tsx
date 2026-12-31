import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { Select } from './Select';

const OPTIONS = (
  <>
    <option value="normal">Actividad normal</option>
    <option value="low">Baja actividad</option>
  </>
);

describe('Select', () => {
  it('cambia el valor cuando se elige «Baja actividad»', async () => {
    const user = userEvent.setup();
    render(
      <Select aria-label="Temporada" defaultValue="normal">
        {OPTIONS}
      </Select>,
    );
    const select = screen.getByRole('combobox', { name: 'Temporada' });

    await user.selectOptions(select, 'Baja actividad');

    expect(select).toHaveValue('low');
  });

  it('reenvía ref al elemento select', () => {
    const ref = createRef<HTMLSelectElement>();

    render(
      <Select ref={ref} aria-label="Temporada">
        {OPTIONS}
      </Select>,
    );

    expect(ref.current).toBe(screen.getByRole('combobox'));
  });

  it('usa el borde de error cuando aria-invalid es true', () => {
    render(
      <Select aria-label="Temporada" aria-invalid="true">
        {OPTIONS}
      </Select>,
    );

    const select = screen.getByRole('combobox');
    expect(select).toBeInvalid();
    expect(select).toHaveClass('border-control-border', 'aria-invalid:border-danger-border');
  });

  it('no cambia de valor ni recibe foco cuando está deshabilitado', async () => {
    const user = userEvent.setup();
    render(
      <Select aria-label="Temporada" defaultValue="normal" disabled>
        {OPTIONS}
      </Select>,
    );
    const select = screen.getByRole('combobox');

    await user.tab();
    await user.selectOptions(select, 'Baja actividad');

    expect(select).not.toHaveFocus();
    expect(select).toHaveValue('normal');
    expect(select).toHaveClass('disabled:opacity-60');
  });
});
