import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { writeDisplayPreferences } from '@/lib/displayStorage';
import { LocationProbe, currentPath } from '@/test/LocationProbe';
import { renderWithProviders } from '@/test/renderWithProviders';
import { S1 } from '@/test/services';
import { MobileMenu } from './MobileMenu';

function renderMobileMenu({ open = true, route = `/${S1}/cuadrantes` } = {}) {
  const onOpenChange = vi.fn<(open: boolean) => void>();
  const view = renderWithProviders(
    <>
      <MobileMenu open={open} onOpenChange={onOpenChange} />
      <LocationProbe />
    </>,
    { route },
  );
  return { ...view, onOpenChange };
}

function panel(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Menú principal' });
}

describe('MobileMenu', () => {
  it('no pinta ningún diálogo ni navegación cuando está cerrado', () => {
    renderMobileMenu({ open: false });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('muestra un diálogo «Menú principal» con el logo y la navegación «Principal», siempre con texto, cuando está abierto', () => {
    renderMobileMenu();

    const dialog = panel();
    const logo = within(dialog).getByRole('link', { name: 'Turnix' });
    expect(logo).toHaveAttribute('href', `/${S1}/cuadrantes`);
    expect(logo.querySelectorAll('img')).toHaveLength(2);
    const links = within(
      within(dialog).getByRole('navigation', { name: 'Principal' }),
    ).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Cuadrantes', `/${S1}/cuadrantes`],
      ['Plantilla', `/${S1}/plantilla`],
      ['Equidad', `/${S1}/equidad/anual`],
      ['Servicio', `/${S1}/servicio/perfiles`],
    ]);
    for (const link of links) {
      expect(link.querySelector('.sr-only')).toBeNull();
    }
    expect(within(dialog).getByRole('link', { name: 'Cuadrantes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('se muestra desplegado aunque el menú lateral esté plegado en las preferencias', () => {
    writeDisplayPreferences({ sidebarCollapsed: true });

    renderMobileMenu();

    const equity = within(panel()).getByRole('link', { name: 'Equidad' });
    expect(equity.querySelector('.sr-only')).toBeNull();
    expect(
      within(panel()).getByRole('link', { name: 'Turnix' }).querySelectorAll('img'),
    ).toHaveLength(2);
  });

  it('lleva a Equidad y avisa de que hay que cerrarlo cuando se pulsa «Equidad»', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderMobileMenu();

    await user.click(within(panel()).getByRole('link', { name: 'Equidad' }));

    expect(currentPath()).toBe(`/${S1}/equidad/anual`);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('avisa de que hay que cerrarlo también cuando se pulsa el área en la que ya se está o el logo', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderMobileMenu({ route: `/${S1}/plantilla` });

    await user.click(within(panel()).getByRole('link', { name: 'Plantilla' }));

    expect(currentPath()).toBe(`/${S1}/plantilla`);
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    await user.click(within(panel()).getByRole('link', { name: 'Turnix' }));

    expect(currentPath()).toBe(`/${S1}/cuadrantes`);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('avisa del cierre sin cambiar de ruta cuando se pulsa Escape', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderMobileMenu({ route: `/${S1}/servicio/guardias` });

    await user.keyboard('{Escape}');

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(currentPath()).toBe(`/${S1}/servicio/guardias`);
  });

  it('avisa del cierre sin cambiar de ruta cuando se pulsa «Cerrar menú»', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderMobileMenu({ route: `/${S1}/servicio/guardias` });

    await user.click(within(panel()).getByRole('button', { name: 'Cerrar menú' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(currentPath()).toBe(`/${S1}/servicio/guardias`);
  });

  it('devuelve el foco al botón que lo abrió cuando se cierra', async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
          >
            Abrir menú
          </button>
          <MobileMenu open={open} onOpenChange={setOpen} />
        </>
      );
    }
    const user = userEvent.setup();
    renderWithProviders(<Harness />, { route: `/${S1}/cuadrantes` });
    const opener = screen.getByRole('button', { name: 'Abrir menú' });

    await user.click(opener);
    expect(panel()).toContainElement(document.activeElement as HTMLElement);

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(opener).toHaveFocus();
    });
  });

  it('lleva el foco dentro del diálogo cuando se abre', () => {
    renderMobileMenu();

    expect(panel()).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(document.body);
  });
});
