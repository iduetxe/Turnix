import { useQuery } from '@tanstack/react-query';
import { createApiClient } from './client';
import type { components } from './schema.gen';

export type PingResponse = components['schemas']['PingResponse'];

/** Protección de forma: el back podría responder 2xx con un cuerpo que no cumple el contrato. */
function isPingResponse(value: unknown): value is PingResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return record.message === 'pong' && typeof record.version === 'string';
}

/** Llama a `GET /api/v1/ping` (operationId `getPing`); lanza un error si falla la red, el estado no es 2xx o la forma no es la esperada. */
export async function fetchPing(signal?: AbortSignal): Promise<PingResponse> {
  const { data, response } = await createApiClient().GET('/api/v1/ping', { signal });
  if (!response.ok) {
    throw new Error(`Ping failed with HTTP ${String(response.status)}`);
  }
  const body: unknown = data;
  if (!isPingResponse(body)) {
    throw new Error('Ping returned an unexpected body');
  }
  return body;
}

/** Estado de `GET /api/v1/ping`. Sin reintentos: el error se muestra en cuanto falla. */
export function usePing() {
  return useQuery({
    queryKey: ['ping'],
    queryFn: ({ signal }) => fetchPing(signal),
    retry: false,
  });
}
