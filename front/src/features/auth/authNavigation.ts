/** Datos que la guarda de rutas deja en el `state` del router al llevar al inicio de sesión. */
export type LoginLocationState = {
  from?: { pathname: string; search?: string; hash?: string };
  reason?: 'expired';
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Ruta a la que volver tras iniciar sesión. Sale del `state` del router (no de la URL), así que
 * un enlace externo no puede elegir el destino; sin ruta válida, la portada.
 */
export function redirectTargetFrom(state: unknown): string {
  if (!isRecord(state) || !isRecord(state.from)) {
    return '/';
  }
  const pathname = asString(state.from.pathname);
  if (!pathname.startsWith('/') || pathname.startsWith('//') || pathname === '/login') {
    return '/';
  }
  return `${pathname}${asString(state.from.search)}${asString(state.from.hash)}`;
}

/** Indica si se llegó al inicio de sesión porque la sesión caducó (401 del back). */
export function isExpiredFrom(state: unknown): boolean {
  return isRecord(state) && state.reason === 'expired';
}
