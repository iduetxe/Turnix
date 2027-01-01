import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readDisplayPreferences } from '@/lib/displayStorage';
import { renderHookWithProviders } from '@/test/renderWithProviders';
import { useSidebarCollapsed } from './useSidebarCollapsed';

describe('useSidebarCollapsed', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('arranca desplegado cuando no hay ninguna preferencia guardada', () => {
    const { result } = renderHookWithProviders(() => useSidebarCollapsed());

    expect(result.current.collapsed).toBe(false);
  });

  it('pliega el menú y guarda la preferencia cuando se llama a toggle', () => {
    const { result } = renderHookWithProviders(() => useSidebarCollapsed());

    act(() => {
      result.current.toggle();
    });

    expect(result.current.collapsed).toBe(true);
    expect(readDisplayPreferences()).toEqual({ sidebarCollapsed: true });
  });

  it('arranca plegado desde el primer render cuando se vuelve a montar tras plegarlo', () => {
    const first = renderHookWithProviders(() => useSidebarCollapsed());
    act(() => {
      first.result.current.toggle();
    });
    first.unmount();

    const states: boolean[] = [];
    renderHookWithProviders(() => {
      const sidebar = useSidebarCollapsed();
      states.push(sidebar.collapsed);
      return sidebar;
    });

    expect(states[0]).toBe(true);
    expect(states).not.toContain(false);
  });

  it('despliega el menú y lo guarda cuando se llama a toggle por segunda vez', () => {
    const { result } = renderHookWithProviders(() => useSidebarCollapsed());

    act(() => {
      result.current.toggle();
    });
    act(() => {
      result.current.toggle();
    });

    expect(result.current.collapsed).toBe(false);
    expect(readDisplayPreferences()).toEqual({ sidebarCollapsed: false });
  });

  it('cambia el estado igualmente cuando guardar la preferencia falla', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('El almacenamiento está bloqueado', 'SecurityError');
    });
    const { result } = renderHookWithProviders(() => useSidebarCollapsed());

    act(() => {
      result.current.toggle();
    });

    expect(result.current.collapsed).toBe(true);
    expect(readDisplayPreferences()).toEqual({ sidebarCollapsed: false });
  });
});
