import { afterEach, describe, expect, it, vi } from 'vitest';
import { getApiBaseUrl, getAppEnv, getFirebaseConfig, isUiCatalogEnabled } from './config';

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

describe('isUiCatalogEnabled', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('devuelve false cuando VITE_APP_ENV es prod', () => {
    vi.stubEnv('VITE_APP_ENV', 'prod');

    expect(isUiCatalogEnabled()).toBe(false);
  });

  it.each(['dev', 'e2e'])('devuelve true cuando VITE_APP_ENV es %s', (env) => {
    vi.stubEnv('VITE_APP_ENV', env);

    expect(isUiCatalogEnabled()).toBe(true);
  });

  it('devuelve true cuando VITE_APP_ENV no está definida', () => {
    vi.stubEnv('VITE_APP_ENV', undefined);

    expect(isUiCatalogEnabled()).toBe(true);
  });
});

describe('getFirebaseConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function stubFirebaseEnv(values: Partial<Record<string, string | undefined>>): void {
    for (const name of [
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_AUTH_DOMAIN',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_AUTH_EMULATOR_URL',
    ]) {
      vi.stubEnv(name, values[name]);
    }
  }

  it('devuelve ok con los tres valores cuando están definidos', () => {
    stubFirebaseEnv({
      VITE_FIREBASE_API_KEY: 'clave-web-ficticia',
      VITE_FIREBASE_AUTH_DOMAIN: 'turnix-dev-example.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'turnix-dev-example',
    });

    expect(getFirebaseConfig()).toEqual({
      status: 'ok',
      apiKey: 'clave-web-ficticia',
      authDomain: 'turnix-dev-example.firebaseapp.com',
      projectId: 'turnix-dev-example',
    });
  });

  it('devuelve missing con la lista exacta de variables que faltan o están vacías', () => {
    stubFirebaseEnv({
      VITE_FIREBASE_AUTH_DOMAIN: '',
      VITE_FIREBASE_PROJECT_ID: 'turnix-dev-example',
    });

    expect(getFirebaseConfig()).toEqual({
      status: 'missing',
      missing: ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN'],
    });
  });

  it('devuelve missing con las tres variables cuando no hay ninguna configuración', () => {
    stubFirebaseEnv({});

    expect(getFirebaseConfig()).toEqual({
      status: 'missing',
      missing: ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID'],
    });
  });

  it('devuelve ok con los valores de demostración y la URL cuando solo está el emulador', () => {
    stubFirebaseEnv({ VITE_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099' });

    expect(getFirebaseConfig()).toEqual({
      status: 'ok',
      apiKey: 'demo-api-key',
      authDomain: 'localhost',
      projectId: 'demo-turnix',
      emulatorUrl: 'http://127.0.0.1:9099',
    });
  });

  it('respeta los valores definidos y añade la URL cuando hay emulador y configuración', () => {
    stubFirebaseEnv({
      VITE_FIREBASE_PROJECT_ID: 'turnix-local',
      VITE_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099',
    });

    expect(getFirebaseConfig()).toEqual({
      status: 'ok',
      apiKey: 'demo-api-key',
      authDomain: 'localhost',
      projectId: 'turnix-local',
      emulatorUrl: 'http://127.0.0.1:9099',
    });
  });
});
