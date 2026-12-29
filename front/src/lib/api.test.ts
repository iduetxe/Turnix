import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPing } from './api';

const BASE_URL = 'https://turnix-dev-back-abc123-no.a.run.app';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('fetchPing', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', BASE_URL);
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('llama a <base>/api/v1/ping cuando se invoca', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: 'pong', version: '3f2c1ab' }));

    await fetchPing();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE_URL}/api/v1/ping`);
  });

  it('pasa la señal de cancelación a fetch cuando se indica', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: 'pong', version: '3f2c1ab' }));
    const controller = new AbortController();

    await fetchPing(controller.signal);

    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
  });

  it('devuelve el cuerpo cuando el API responde 200 con pong', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: 'pong', version: '3f2c1ab' }));

    await expect(fetchPing()).resolves.toEqual({ message: 'pong', version: '3f2c1ab' });
  });

  it('lanza un error cuando el API responde 500', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'error' }, 500));

    await expect(fetchPing()).rejects.toThrow();
  });

  it('lanza un error cuando el API responde 200 con una forma inesperada', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ foo: 'bar' }));

    await expect(fetchPing()).rejects.toThrow();
  });

  it('lanza un error cuando falla la red', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(fetchPing()).rejects.toThrow();
  });
});
