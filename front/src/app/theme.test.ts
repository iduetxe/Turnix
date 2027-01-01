import { describe, expect, it } from 'vitest';
import { contrastRatio } from '@/lib/colorContrast';
import css from '../index.css?raw';

const WHITE = '#FFFFFF';

/** Extrae los `--color-<nombre>: #hex;` declarados dentro del bloque `@theme` de `index.css`. */
function themeColors(source: string): Map<string, string> {
  const theme = /@theme\s*\{([^}]*)\}/.exec(source)?.[1] ?? '';
  const colors = new Map<string, string>();
  for (const match of theme.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6});/g)) {
    const [, name, value] = match;
    if (name !== undefined && value !== undefined) {
      colors.set(name, value.toUpperCase());
    }
  }
  return colors;
}

const colors = themeColors(css);

function color(name: string): string {
  if (name === 'white') {
    return WHITE;
  }
  const value = colors.get(name);
  if (value === undefined) {
    throw new Error(`Falta el token --color-${name} en @theme de src/index.css`);
  }
  return value;
}

/** Colores oficiales de la guía «Catálogo UI & Pantone». */
const GUIDE_COLORS: [string, string][] = [
  ['turnix-blue', '#E3EDF7'],
  ['mint', '#D5EDE2'],
  ['lavender', '#E5E0F2'],
  ['coral', '#FFE8DC'],
  ['cream', '#FFF8E7'],
  ['neutral-gray', '#F4F6F9'],
  ['abyss', '#1E2D4A'],
];

const TEXT = 4.5;
const NON_TEXT = 3;

/** Pares [primer plano, fondo, mínimo] de design D2: 4,5 para texto y 3 para bordes y foco. */
const PAIRS: [string, string, number][] = [
  ['abyss', 'white', TEXT],
  ['abyss', 'turnix-blue', TEXT],
  ['abyss', 'turnix-blue-hover', TEXT],
  ['abyss', 'neutral-gray', TEXT],
  ['abyss', 'cream', TEXT],
  ['white', 'abyss', TEXT],
  ['white', 'danger', TEXT],
  ['danger', 'white', TEXT],
  ['danger', 'neutral-gray', TEXT],
  ['coral-ink', 'coral', TEXT],
  ['mint-ink', 'mint', TEXT],
  ['lavender-ink', 'lavender', TEXT],
  ['muted-ink', 'white', TEXT],
  ['muted-ink', 'neutral-gray', TEXT],
  ['control-border', 'white', NON_TEXT],
  ['control-border', 'neutral-gray', NON_TEXT],
  ['danger-border', 'white', NON_TEXT],
  ['abyss', 'neutral-gray', NON_TEXT],
];

describe('tema de Turnix (src/index.css)', () => {
  it.each(GUIDE_COLORS)('declara el color de la guía %s con el valor %s', (name, value) => {
    expect(colors.get(name)).toBe(value);
  });

  it.each(PAIRS)(
    '%s sobre %s cumple el contraste mínimo de %s:1',
    (foreground, background, min) => {
      const ratio = contrastRatio(color(foreground), color(background));

      expect(
        ratio,
        `${foreground} sobre ${background}: ${ratio.toFixed(2)}:1 < ${String(min)}:1`,
      ).toBeGreaterThanOrEqual(min);
    },
  );
});
