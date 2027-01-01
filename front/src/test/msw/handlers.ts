import { http, HttpResponse } from 'msw';
import type { components } from '@/api/schema.gen';

type PingResponse = components['schemas']['PingResponse'];
type MeResponse = components['schemas']['MeResponse'];

/** Respuesta por defecto de `GET /api/v1/ping` en los tests unitarios. */
export const DEFAULT_PING: PingResponse = { message: 'pong', version: 'test' };

/** URL de `GET /api/v1/ping` en cualquier origen (la base sale de `VITE_API_BASE_URL`). */
export const PING_URL = '*/api/v1/ping';

/** Respuesta por defecto de `GET /api/v1/me` en los tests unitarios (datos ficticios). */
export const DEFAULT_ME: MeResponse = {
  name: 'Ana García',
  email: 'ana.garcia@example.com',
  is_super_admin: false,
};

/** URL de `GET /api/v1/me` en cualquier origen. */
export const ME_URL = '*/api/v1/me';

/** Handlers por defecto, tipados con el contrato. Cada test los sobrescribe con `server.use(...)`. */
export const handlers = [
  http.get(PING_URL, () => HttpResponse.json(DEFAULT_PING)),
  http.get(ME_URL, () => HttpResponse.json(DEFAULT_ME)),
];
