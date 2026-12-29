import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAppEnv } from './config';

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
