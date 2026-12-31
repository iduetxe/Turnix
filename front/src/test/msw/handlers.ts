import { http, HttpResponse } from 'msw';
import type { components } from '@/api/schema.gen';

type PingResponse = components['schemas']['PingResponse'];

/** Respuesta por defecto de `GET /api/v1/ping` en los tests unitarios. */
export const DEFAULT_PING: PingResponse = { message: 'pong', version: 'test' };

/** URL de `GET /api/v1/ping` en cualquier origen (la base sale de `VITE_API_BASE_URL`). */
export const PING_URL = '*/api/v1/ping';

/** Handlers por defecto, tipados con el contrato. Cada test los sobrescribe con `server.use(...)`. */
export const handlers = [http.get(PING_URL, () => HttpResponse.json(DEFAULT_PING))];
