import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';

/** `public/favicon.svg` si existe (Vite lo sirve tal cual en `/favicon.svg`). */
const publicSvgs = import.meta.glob<string>('../../public/favicon.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('favicon', () => {
  it('se declara en index.html como SVG servido en /favicon.svg', () => {
    expect(indexHtml).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg"');
  });

  it('existe en public/favicon.svg y es un SVG con viewBox cuadrado', () => {
    const favicon = publicSvgs['../../public/favicon.svg'];

    expect(favicon).toBeDefined();
    expect(favicon?.trimStart()).toMatch(/^(<svg|<\?xml)/);
    const viewBox = /viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"/.exec(favicon ?? '');
    const width = viewBox?.[1];
    const height = viewBox?.[2];
    expect(width).toBeDefined();
    expect(width).toBe(height);
  });
});
