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

/** Configuración web de Firebase Auth: completa o con la lista de variables que faltan. */
export type FirebaseConfig =
  | {
      status: 'ok';
      apiKey: string;
      authDomain: string;
      projectId: string;
      /** URL del emulador de Firebase Auth (solo desarrollo local). */
      emulatorUrl?: string;
    }
  | { status: 'missing'; missing: string[] };

/** Valores que acepta el emulador de Firebase Auth cuando no hay configuración real. */
const EMULATOR_DEFAULTS = {
  apiKey: 'demo-api-key',
  authDomain: 'localhost',
  projectId: 'demo-turnix',
} as const;

function readEnv(value: string | undefined): string | undefined {
  return value !== undefined && value !== '' ? value : undefined;
}

/**
 * Configuración pública de Firebase (`VITE_FIREBASE_*`). Con `VITE_FIREBASE_AUTH_EMULATOR_URL`
 * los valores que falten se sustituyen por los de demostración, que el emulador acepta.
 */
export function getFirebaseConfig(): FirebaseConfig {
  const values = {
    apiKey: readEnv(import.meta.env.VITE_FIREBASE_API_KEY),
    authDomain: readEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: readEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID),
  };
  const emulatorUrl = readEnv(import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL);

  if (emulatorUrl !== undefined) {
    return {
      status: 'ok',
      apiKey: values.apiKey ?? EMULATOR_DEFAULTS.apiKey,
      authDomain: values.authDomain ?? EMULATOR_DEFAULTS.authDomain,
      projectId: values.projectId ?? EMULATOR_DEFAULTS.projectId,
      emulatorUrl,
    };
  }

  const { apiKey, authDomain, projectId } = values;
  if (apiKey === undefined || authDomain === undefined || projectId === undefined) {
    const missing: string[] = [];
    if (apiKey === undefined) missing.push('VITE_FIREBASE_API_KEY');
    if (authDomain === undefined) missing.push('VITE_FIREBASE_AUTH_DOMAIN');
    if (projectId === undefined) missing.push('VITE_FIREBASE_PROJECT_ID');
    return { status: 'missing', missing };
  }
  return { status: 'ok', apiKey, authDomain, projectId };
}
