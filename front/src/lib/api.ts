import { getApiBaseUrl } from './config';

/**
 * Respuesta `200` de `GET /api/v1/ping` (operationId `getPing` en `docs/contracts/openapi.yaml`).
 * Escrita a mano hasta que se genere el cliente desde el contrato (design D10 de `back-skeleton`).
 */
export type PingResponse = {
  message: 'pong';
  version: string;
};

function isPingResponse(value: unknown): value is PingResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return record.message === 'pong' && typeof record.version === 'string';
}

/** Llama a `GET /api/v1/ping`; lanza un error si falla la red, el estado no es 2xx o la forma no es la esperada. */
export async function fetchPing(signal?: AbortSignal): Promise<PingResponse> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/ping`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) {
    throw new Error(`Ping failed with HTTP ${String(response.status)}`);
  }
  const body: unknown = await response.json();
  if (!isPingResponse(body)) {
    throw new Error('Ping returned an unexpected body');
  }
  return body;
}
