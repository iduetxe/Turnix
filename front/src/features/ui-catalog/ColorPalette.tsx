import { useId } from 'react';
import { useTranslation } from 'react-i18next';

type PaletteColor = {
  nameKey:
    | 'uiCatalog.palette.turnixBlue'
    | 'uiCatalog.palette.mint'
    | 'uiCatalog.palette.lavender'
    | 'uiCatalog.palette.coral'
    | 'uiCatalog.palette.cream'
    | 'uiCatalog.palette.neutralGray'
    | 'uiCatalog.palette.abyss';
  hex: string;
  /** Clase de Tailwind del token (literal para que Tailwind la genere). */
  swatchClass: string;
};

/** Colores oficiales de la guía «Catálogo UI & Pantone» (tokens de `src/index.css`). */
const GUIDE_COLORS: PaletteColor[] = [
  { nameKey: 'uiCatalog.palette.turnixBlue', hex: '#E3EDF7', swatchClass: 'bg-turnix-blue' },
  { nameKey: 'uiCatalog.palette.mint', hex: '#D5EDE2', swatchClass: 'bg-mint' },
  { nameKey: 'uiCatalog.palette.lavender', hex: '#E5E0F2', swatchClass: 'bg-lavender' },
  { nameKey: 'uiCatalog.palette.coral', hex: '#FFE8DC', swatchClass: 'bg-coral' },
  { nameKey: 'uiCatalog.palette.cream', hex: '#FFF8E7', swatchClass: 'bg-cream' },
  { nameKey: 'uiCatalog.palette.neutralGray', hex: '#F4F6F9', swatchClass: 'bg-neutral-gray' },
  { nameKey: 'uiCatalog.palette.abyss', hex: '#1E2D4A', swatchClass: 'bg-abyss' },
];

/** Muestra de la paleta: nombre y hex de cada color de la guía. */
export function ColorPalette() {
  const { t } = useTranslation();
  const titleId = useId();

  return (
    <section className="flex flex-col gap-4">
      <h2 id={titleId} className="text-xl font-semibold">
        {t('uiCatalog.palette.title')}
      </h2>
      <ul
        aria-labelledby={titleId}
        className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
      >
        {GUIDE_COLORS.map((color) => (
          <li
            key={color.hex}
            className="flex flex-col gap-2 rounded-xl border border-control-border bg-white p-3"
          >
            <span
              aria-hidden="true"
              className={`h-12 rounded-lg border border-control-border ${color.swatchClass}`}
            />
            <span className="text-sm font-medium">{t(color.nameKey)}</span>
            <span className="font-mono text-sm text-muted-ink">{color.hex}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
