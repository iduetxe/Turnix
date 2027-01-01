/**
 * Datos de visualización guardados en el navegador (ADR 0005). Es el único módulo que toca
 * `localStorage` (lo que se recuerda entre visitas) y `sessionStorage` (lo que solo dura la sesión
 * de la pestaña); el lint los rechaza en cualquier otro fichero. Nunca tokens, datos personales ni
 * datos de un Servicio.
 */

/** Lista cerrada de lo que se recuerda entre visitas. */
export type DisplayPreferences = {
  /** Menú lateral plegado (solo iconos). */
  sidebarCollapsed: boolean;
};

const STORAGE_KEY = 'turnix.displayPreferences';

const DEFAULT_PREFERENCES: DisplayPreferences = { sidebarCollapsed: false };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Valida campo a campo: lo que no es del tipo esperado vuelve a su valor por defecto. */
function parsePreferences(raw: string | null): DisplayPreferences {
  if (raw === null) {
    return { ...DEFAULT_PREFERENCES };
  }
  const stored: unknown = JSON.parse(raw);
  if (!isRecord(stored)) {
    return { ...DEFAULT_PREFERENCES };
  }
  return {
    sidebarCollapsed:
      typeof stored.sidebarCollapsed === 'boolean'
        ? stored.sidebarCollapsed
        : DEFAULT_PREFERENCES.sidebarCollapsed,
  };
}

/**
 * Preferencias guardadas. Con el almacenamiento bloqueado o un contenido que no es válido devuelve
 * los valores por defecto, sin lanzar; las claves desconocidas se descartan.
 */
export function readDisplayPreferences(): DisplayPreferences {
  try {
    return parsePreferences(localStorage.getItem(STORAGE_KEY));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

/** Guarda un cambio sobre las preferencias actuales. Si el almacenamiento falla, no hace nada. */
export function writeDisplayPreferences(patch: Partial<DisplayPreferences>): void {
  const next: DisplayPreferences = { ...readDisplayPreferences(), ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Almacenamiento bloqueado (modo privado, cuota, política del navegador): no se recuerda.
  }
}

/** Olvida las preferencias guardadas (vuelven a ser las de por defecto). */
export function clearDisplayPreferences(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Almacenamiento bloqueado: no hay nada que borrar.
  }
}
