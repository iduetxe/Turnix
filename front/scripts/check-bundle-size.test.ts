// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  BUNDLE_LIMIT_BYTES,
  checkBundleSize,
  initialJsFiles,
  type ViteManifest,
} from './check-bundle-size';

const KB = 1024;

const MANIFEST: ViteManifest = {
  'index.html': {
    file: 'assets/index-a1.js',
    isEntry: true,
    imports: ['_vendor-b2.js'],
    dynamicImports: ['src/features/lazy/LazyPage.tsx'],
    css: ['assets/index-c3.css'],
  },
  '_vendor-b2.js': { file: 'assets/vendor-b2.js', imports: ['_shared-d4.js'] },
  '_shared-d4.js': { file: 'assets/shared-d4.js', imports: ['_vendor-b2.js'] },
  'src/features/lazy/LazyPage.tsx': {
    file: 'assets/LazyPage-e5.js',
    isDynamicEntry: true,
    imports: ['_shared-d4.js'],
  },
};

describe('initialJsFiles', () => {
  it('devuelve la entrada y sus imports estáticos (transitivos, sin repetir) e ignora los dynamicImports', () => {
    expect(initialJsFiles(MANIFEST)).toEqual([
      'assets/index-a1.js',
      'assets/vendor-b2.js',
      'assets/shared-d4.js',
    ]);
  });

  it('lanza un error cuando el manifiesto no tiene la entrada index.html', () => {
    expect(() => initialJsFiles({})).toThrow('index.html');
  });
});

describe('checkBundleSize', () => {
  it('fija el límite en 250 kB', () => {
    expect(BUNDLE_LIMIT_BYTES).toBe(250 * KB);
  });

  it('devuelve error con el tamaño y el límite cuando el JS inicial ocupa 262 kB gzip', () => {
    expect(checkBundleSize(262 * KB)).toEqual({
      ok: false,
      message: 'JS inicial: 262 kB gzip (límite 250 kB)',
    });
  });

  it('devuelve éxito con el tamaño cuando el JS inicial ocupa 120 kB gzip', () => {
    expect(checkBundleSize(120 * KB)).toEqual({
      ok: true,
      message: 'JS inicial: 120 kB gzip (límite 250 kB)',
    });
  });

  it('redondea a un decimal', () => {
    expect(checkBundleSize(64.71 * KB).message).toBe('JS inicial: 64.7 kB gzip (límite 250 kB)');
  });
});
