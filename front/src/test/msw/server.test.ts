import { describe, expect, it } from 'vitest';

const API = 'http://localhost:8000';

describe('servidor MSW de los tests unitarios', () => {
  it('rechaza una petición cuando no tiene handler (onUnhandledFrame: error)', async () => {
    const error: unknown = await fetch(`${API}/api/v1/sin-simular`).then(
      () => null,
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(TypeError);
    expect(String((error as TypeError).cause)).toContain('onUnhandledFrame');
  });

  it('responde pong con versión a GET /api/v1/ping con el handler por defecto', async () => {
    const response = await fetch(`${API}/api/v1/ping`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ message: 'pong', version: 'test' });
  });
});
