import createClient, { type Middleware } from 'openapi-fetch';
import { getApiBaseUrl } from '@/lib/config';
import type { paths } from './schema.gen';

/**
 * Sesión que `auth/` registra en el cliente de API: `api/` no puede importar `auth/`, así que la
 * sesión se inyecta aquí (design D3) y cualquier hook de `api/` hereda el token y la reacción a
 * `401`/`403`.
 */
export type ApiAuth = {
  /** ID token vigente o `null` sin sesión. */
  getIdToken: () => Promise<string | null>;
  /** El back ha respondido `401`: la sesión ha caducado o se ha rechazado. */
  onUnauthorized: () => void;
  /** El back ha respondido `403`: la persona no tiene acceso. */
  onForbidden: () => void;
};

let apiAuth: ApiAuth | null = null;

/**
 * Registra (o retira, con `null`) la sesión del cliente de API. Devuelve una función de limpieza
 * que la retira solo si sigue siendo la registrada.
 */
export function configureApiAuth(auth: ApiAuth | null): () => void {
  apiAuth = auth;
  return () => {
    if (apiAuth === auth) {
      apiAuth = null;
    }
  };
}

const authMiddleware: Middleware = {
  async onRequest({ request }) {
    const token = apiAuth === null ? null : await apiAuth.getIdToken();
    if (token !== null) {
      request.headers.set('Authorization', `Bearer ${token}`);
    }
    return request;
  },
  onResponse({ response }) {
    if (response.status === 401) {
      apiAuth?.onUnauthorized();
    } else if (response.status === 403) {
      apiAuth?.onForbidden();
    }
    return response;
  },
};

/**
 * Cliente tipado del API del back, generado desde `docs/contracts/openapi.yaml`.
 * Se crea por llamada para leer siempre la `VITE_API_BASE_URL` vigente. Añade el ID token de la
 * sesión registrada con `configureApiAuth` y le avisa de los `401` y `403`.
 */
export function createApiClient() {
  const client = createClient<paths>({ baseUrl: getApiBaseUrl() });
  client.use(authMiddleware);
  return client;
}
