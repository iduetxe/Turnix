import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import { UiCatalogPage } from './UiCatalogPage';

describe('UiCatalogPage', () => {
  it('muestra el encabezado del catálogo', () => {
    renderWithProviders(<UiCatalogPage />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Catálogo de componentes' }),
    ).toBeInTheDocument();
  });

  it('lista los siete colores de la guía con nombre y hex', () => {
    renderWithProviders(<UiCatalogPage />);

    const palette = screen.getByRole('list', { name: 'Paleta' });
    const items = within(palette).getAllByRole('listitem');
    expect(items).toHaveLength(7);
    for (const [name, hex] of [
      ['Azul Turnix', '#E3EDF7'],
      ['Verde Menta', '#D5EDE2'],
      ['Lavanda Suave', '#E5E0F2'],
      ['Coral Claro', '#FFE8DC'],
      ['Crema Cálido', '#FFF8E7'],
      ['Gris Neutro', '#F4F6F9'],
      ['Azul Abisal', '#1E2D4A'],
    ] as const) {
      const item = within(palette).getByText(name).closest('li');
      expect(item).not.toBeNull();
      expect(within(item as HTMLElement).getByText(hex)).toBeInTheDocument();
    }
  });

  it.each([
    {
      control: 'campo de texto',
      normal: 'Nombre del servicio',
      hint: ['Nombre corto', 'Se muestra en la vista móvil'],
      error: ['Correo electrónico', 'Escribe un correo electrónico válido'],
      required: 'Nombre de contacto (obligatorio)',
      disabled: 'Identificador del servicio',
    },
    {
      control: 'selector',
      normal: 'Temporada',
      hint: ['Temporada de verano', 'Afecta a la dotación de fin de semana'],
      error: ['Temporada de Navidad', 'Elige la temporada que se aplica'],
      required: 'Temporada de Semana Santa (obligatorio)',
      disabled: 'Temporada del periodo publicado',
    },
    {
      control: 'área de texto',
      normal: 'Comentario',
      hint: ['Observaciones', 'Opcional: lo verá quien revise la petición'],
      error: ['Motivo', 'Indica el motivo de la petición'],
      required: 'Descripción de la petición (obligatorio)',
      disabled: 'Notas del cuadrante publicado',
    },
  ] as const)(
    'muestra el $control en sus estados normal, con ayuda, con error, obligatorio y deshabilitado',
    (states) => {
      renderWithProviders(<UiCatalogPage />);

      const normal = screen.getByLabelText(states.normal);
      expect(normal).toBeEnabled();
      expect(normal).not.toHaveAttribute('aria-invalid');

      const [hintLabel, hintText] = states.hint;
      expect(screen.getByLabelText(hintLabel)).toHaveAccessibleDescription(hintText);

      const [errorLabel, errorText] = states.error;
      const withError = screen.getByLabelText(errorLabel);
      expect(withError).toHaveAttribute('aria-invalid', 'true');
      expect(withError).toHaveAccessibleDescription(errorText);

      expect(screen.getByLabelText(states.required)).toBeRequired();
      expect(screen.getByLabelText(states.disabled)).toBeDisabled();
    },
  );

  it('muestra el selector con las opciones «Actividad normal» y «Baja actividad»', () => {
    renderWithProviders(<UiCatalogPage />);

    const select = screen.getByRole('combobox', { name: 'Temporada' });
    expect(within(select).getByRole('option', { name: 'Actividad normal' })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: 'Baja actividad' })).toBeInTheDocument();
  });

  it('muestra botones de las cuatro variantes en los dos tamaños y uno deshabilitado', () => {
    renderWithProviders(<UiCatalogPage />);

    for (const [name, variantClass] of [
      ['Guardar', 'bg-abyss'],
      ['Generar cuadrante', 'bg-turnix-blue'],
      ['Exportar', 'border-control-border'],
      ['Eliminar', 'bg-danger'],
    ] as const) {
      const buttons = screen.getAllByRole('button', { name });
      expect(buttons).toHaveLength(2);
      expect(buttons[0]).toHaveClass(variantClass, 'h-10');
      expect(buttons[1]).toHaveClass(variantClass, 'h-8');
    }
    expect(screen.getByRole('button', { name: 'Publicar' })).toBeDisabled();
  });

  it('muestra el marcador «En progreso» en su apartado', () => {
    renderWithProviders(<UiCatalogPage />);

    const section = screen.getByRole('region', { name: 'Marcador «En progreso»' });
    expect(within(section).getByText('En progreso')).toBeInTheDocument();
    expect(within(section).getByText('Estamos construyendo esta pantalla.')).toBeInTheDocument();
  });
});
