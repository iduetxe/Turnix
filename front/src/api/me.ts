import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createApiClient } from './client';
import type { components } from './schema.gen';

export type MeResponse = components['schemas']['MeResponse'];

/** Clave de la query de `GET /api/v1/me`. */
export const ME_QUERY_KEY = ['me'] as const;

/** Error HTTP de `GET /api/v1/me`, con el estado para decidir si se reintenta. */
export class MeHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`GET /api/v1/me failed with HTTP ${String(status)}`);
    this.name = 'MeHttpError';
    this.status = status;
  }
}

/** Protección de forma: el back podría responder 2xx con un cuerpo que no cumple el contrato. */
function isMeResponse(value: unknown): value is MeResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.name === 'string' &&
    typeof record.email === 'string' &&
    typeof record.is_super_admin === 'boolean'
  );
}

/** Llama a `GET /api/v1/me` (operationId `getMe`); lanza un error si falla la red, el estado no es 2xx o la forma no es la esperada. */
export async function fetchMe(signal?: AbortSignal): Promise<MeResponse> {
  const { data, response } = await createApiClient().GET('/api/v1/me', { signal });
  if (!response.ok) {
    throw new MeHttpError(response.status);
  }
  const body: unknown = data;
  if (!isMeResponse(body)) {
    throw new Error('GET /api/v1/me returned an unexpected body');
  }
  return body;
}

/** Un `401` o `403` no se arregla reintentando: la sesión los gestiona (design D3). */
function isAuthError(error: Error): boolean {
  return error instanceof MeHttpError && (error.status === 401 || error.status === 403);
}

type UseMeOptions = {
  /** Solo se pide con sesión iniciada (por defecto `true`). */
  enabled?: boolean;
};

/**
 * Datos del usuario autenticado. Sin reintentos para `401`/`403`; el resto de errores se
 * reintentan según la configuración del `QueryClient`.
 */
export function useMe({ enabled = true }: UseMeOptions = {}) {
  const queryClient = useQueryClient();
  const defaultRetry = queryClient.getDefaultOptions().queries?.retry;

  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: ({ signal }) => fetchMe(signal),
    enabled,
    retry: (failureCount, error) => {
      if (isAuthError(error)) {
        return false;
      }
      if (typeof defaultRetry === 'function') {
        return defaultRetry(failureCount, error);
      }
      if (typeof defaultRetry === 'number') {
        return failureCount < defaultRetry;
      }
      return defaultRetry ?? false;
    },
  });
}
