import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDisplayPreferences,
  readDisplayPreferences,
  writeDisplayPreferences,
} from './displayStorage';

const STORAGE_KEY = 'turnix.displayPreferences';

function blockedStorage(): never {
  throw new DOMException('El almacenamiento está bloqueado', 'SecurityError');
}

describe('displayStorage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('devuelve el menú desplegado cuando no hay nada guardado', () => {
    expect(readDisplayPreferences()).toEqual({ sidebarCollapsed: false });
  });

  it('devuelve el menú plegado y lo guarda bajo la única clave turnix.displayPreferences cuando se escribe', () => {
    writeDisplayPreferences({ sidebarCollapsed: true });

    expect(readDisplayPreferences()).toEqual({ sidebarCollapsed: true });
    expect(localStorage).toHaveLength(1);
    expect(localStorage.key(0)).toBe(STORAGE_KEY);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({
      sidebarCollapsed: true,
    });
    expect(sessionStorage).toHaveLength(0);
  });

  it.each([
    { stored: 'esto no es JSON', description: 'un texto que no es JSON' },
    { stored: '{"sidebarCollapsed": "sí"}', description: 'un sidebarCollapsed que no es booleano' },
    { stored: 'null', description: 'un JSON que no es un objeto' },
    { stored: '[true]', description: 'una lista' },
  ])(
    'devuelve los valores por defecto sin lanzar cuando lo guardado es $description',
    ({ stored }) => {
      localStorage.setItem(STORAGE_KEY, stored);

      expect(readDisplayPreferences()).toEqual({ sidebarCollapsed: false });
    },
  );

  it('descarta las claves desconocidas al leer y al volver a guardar', () => {
    localStorage.setItem(STORAGE_KEY, '{"sidebarCollapsed": true, "token": "abc"}');

    const preferences = readDisplayPreferences();
    writeDisplayPreferences(preferences);

    expect(preferences).toEqual({ sidebarCollapsed: true });
    expect(localStorage.getItem(STORAGE_KEY)).not.toContain('token');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({
      sidebarCollapsed: true,
    });
  });

  it('conserva lo ya guardado cuando se escribe un cambio vacío', () => {
    writeDisplayPreferences({ sidebarCollapsed: true });

    writeDisplayPreferences({});

    expect(readDisplayPreferences()).toEqual({ sidebarCollapsed: true });
  });

  it('devuelve los valores por defecto cuando leer del almacenamiento lanza', () => {
    localStorage.setItem(STORAGE_KEY, '{"sidebarCollapsed": true}');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blockedStorage);

    expect(readDisplayPreferences()).toEqual({ sidebarCollapsed: false });
  });

  it('no lanza cuando escribir en el almacenamiento lanza', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blockedStorage);

    expect(() => {
      writeDisplayPreferences({ sidebarCollapsed: true });
    }).not.toThrow();
    expect(readDisplayPreferences()).toEqual({ sidebarCollapsed: false });
  });

  it('deja la lectura en los valores por defecto cuando se borran las preferencias', () => {
    writeDisplayPreferences({ sidebarCollapsed: true });

    clearDisplayPreferences();

    expect(readDisplayPreferences()).toEqual({ sidebarCollapsed: false });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('no lanza cuando borrar del almacenamiento lanza', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blockedStorage);

    expect(() => {
      clearDisplayPreferences();
    }).not.toThrow();
  });
});
