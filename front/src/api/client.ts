import createClient from 'openapi-fetch';
import { getApiBaseUrl } from '@/lib/config';
import type { paths } from './schema.gen';

/**
 * Cliente tipado del API del back, generado desde `docs/contracts/openapi.yaml`.
 * Se crea por llamada para leer siempre la `VITE_API_BASE_URL` vigente.
 * La issue #28 añadirá aquí el middleware del ID token de Firebase.
 */
export function createApiClient() {
  return createClient<paths>({ baseUrl: getApiBaseUrl() });
}
