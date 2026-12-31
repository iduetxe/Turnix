const DEFAULT_APP_ENV = 'local';

/** Entorno en el que se ejecuta la aplicación (configuración pública `VITE_APP_ENV`). */
export function getAppEnv(): string {
  const value = import.meta.env.VITE_APP_ENV;
  return value !== undefined && value !== '' ? value : DEFAULT_APP_ENV;
}

const DEFAULT_API_BASE_URL = 'http://localhost:8000';

/**
 * URL base del API del back (configuración pública `VITE_API_BASE_URL`), sin barra final.
 * Si no está definida o está vacía, apunta al back local.
 */
export function getApiBaseUrl(): string {
  const value = import.meta.env.VITE_API_BASE_URL;
  const baseUrl = value !== undefined && value !== '' ? value : DEFAULT_API_BASE_URL;
  return baseUrl.replace(/\/+$/, '');
}

/** El catálogo de componentes (`/catalogo-ui`) solo existe fuera de producción. */
export function isUiCatalogEnabled(): boolean {
  return getAppEnv() !== 'prod';
}
