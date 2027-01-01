import { describe, expect, it } from 'vitest';
import { contrastRatio } from './colorContrast';

describe('contrastRatio', () => {
  it('devuelve 21 cuando compara negro y blanco', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBe(21);
  });

  it('devuelve 11,59 cuando compara Azul Abisal sobre Azul Turnix', () => {
    expect(contrastRatio('#1E2D4A', '#E3EDF7')).toBeCloseTo(11.59, 2);
  });

  it('devuelve el mismo valor cuando se intercambian los colores', () => {
    expect(contrastRatio('#E3EDF7', '#1E2D4A')).toBe(contrastRatio('#1E2D4A', '#E3EDF7'));
  });

  it('acepta hex en minúsculas y mayúsculas cuando representan el mismo color', () => {
    expect(contrastRatio('#1e2d4a', '#e3edf7')).toBe(contrastRatio('#1E2D4A', '#E3EDF7'));
  });

  it('lanza un error cuando el hex no es válido', () => {
    expect(() => contrastRatio('#12', '#FFFFFF')).toThrow(/#12/);
  });
});
