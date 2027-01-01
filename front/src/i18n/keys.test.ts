import { t } from 'i18next';
import { describe, expect, it } from 'vitest';
import './index';

describe('claves de i18n tipadas', () => {
  it('traduce una clave existente de es.json', () => {
    expect(t('app.title')).toBe('Turnix');
  });

  it('marca como error de tipos una clave inexistente', () => {
    // @ts-expect-error -- clave inexistente en es.json: si pasara a ser válida, `pnpm typecheck` falla.
    const value: string = t('app.titel');

    expect(value).toBe('app.titel');
  });
});
