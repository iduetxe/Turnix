const DEFAULT_APP_ENV = 'local';

/** Entorno en el que se ejecuta la aplicación (configuración pública `VITE_APP_ENV`). */
export function getAppEnv(): string {
  const value = import.meta.env.VITE_APP_ENV;
  return value !== undefined && value !== '' ? value : DEFAULT_APP_ENV;
}
