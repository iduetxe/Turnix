import 'i18next';
import type es from './es.json';

/** Tipa las claves de traducción a partir de `es.json`: una clave inexistente es un error de `tsc`. */
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof es };
  }
}
