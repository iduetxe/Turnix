import { afterEach, describe, expect, it, vi } from 'vitest';
import { getApiBaseUrl, getAppEnv } from './config';

describe('getAppEnv', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('devuelve dev cuando VITE_APP_ENV es dev', () => {
    vi.stubEnv('VITE_APP_ENV', 'dev');

    expect(getAppEnv()).toBe('dev');
  });

  it('devuelve local cuando VITE_APP_ENV no está definida', () => {
    vi.stubEnv('VITE_APP_ENV', undefined);

    expect(getAppEnv()).toBe('local');
  });

  it('devuelve local cuando VITE_APP_ENV está vacía', () => {
    vi.stubEnv('VITE_APP_ENV', '');

    expect(getAppEnv()).toBe('local');
  });
});

describe('getApiBaseUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('devuelve la URL configurada cuando VITE_API_BASE_URL está definida', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://turnix-dev-back-abc123-no.a.run.app');

    expect(getApiBaseUrl()).toBe('https://turnix-dev-back-abc123-no.a.run.app');
  });

  it('devuelve http://localhost:8000 cuando VITE_API_BASE_URL no está definida', () => {
    vi.stubEnv('VITE_API_BASE_URL', undefined);

    expect(getApiBaseUrl()).toBe('http://localhost:8000');
  });

  it('devuelve http://localhost:8000 cuando VITE_API_BASE_URL está vacía', () => {
    vi.stubEnv('VITE_API_BASE_URL', '');

    expect(getApiBaseUrl()).toBe('http://localhost:8000');
  });

  it('quita la barra final cuando VITE_API_BASE_URL termina en /', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8000/');

    expect(getApiBaseUrl()).toBe('http://localhost:8000');
  });
});
