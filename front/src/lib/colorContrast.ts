const HEX_COLOR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/** Luminancia relativa de un canal sRGB (0–255) según WCAG 2.1. */
function channelLuminance(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** Luminancia relativa de un color `#RRGGBB` según WCAG 2.1. */
function relativeLuminance(hex: string): number {
  const match = HEX_COLOR.exec(hex);
  if (match === null) {
    throw new Error(`Color hex no válido: ${hex} (se espera #RRGGBB)`);
  }
  const [red, green, blue] = match
    .slice(1, 4)
    .map((component) => channelLuminance(Number.parseInt(component, 16)));
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0);
}

/**
 * Relación de contraste WCAG 2.1 entre dos colores `#RRGGBB` (de 1 a 21). Es simétrica: el orden
 * de los colores no importa.
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const luminanceA = relativeLuminance(hexA);
  const luminanceB = relativeLuminance(hexB);
  const lighter = Math.max(luminanceA, luminanceB);
  const darker = Math.min(luminanceA, luminanceB);
  return (lighter + 0.05) / (darker + 0.05);
}
