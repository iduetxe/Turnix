import { existsSync, statSync } from 'node:fs';
import { dirname, resolve as resolvePath, sep } from 'node:path';

/**
 * Resolver de importaciones (interfaz v2 de `eslint-module-utils`) para `eslint-plugin-boundaries`.
 *
 * Resuelve las importaciones relativas y el alias `@/` (→ `src/` más cercano, igual que en
 * `tsconfig.app.json` y Vite) a ficheros `.ts`/`.tsx` reales. Los paquetes externos no se
 * resuelven, y el plugin los trata como externos (no son capas: los restringe `no-restricted-imports`).
 */
export const interfaceVersion = 2;

type ResolvedResult = { found: true; path: string } | { found: false };

const CANDIDATE_SUFFIXES = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];
const SRC_MARKER = `${sep}src${sep}`;

function srcRootOf(file: string): string | null {
  const index = file.lastIndexOf(SRC_MARKER);
  return index === -1 ? null : file.slice(0, index + SRC_MARKER.length - 1);
}

function basePathFor(source: string, file: string): string | null {
  if (source.startsWith('@/')) {
    const srcRoot = srcRootOf(file);
    return srcRoot === null ? null : resolvePath(srcRoot, source.slice(2));
  }
  if (source.startsWith('.')) {
    return resolvePath(dirname(file), source);
  }
  return null;
}

export function resolve(source: string, file: string): ResolvedResult {
  const basePath = basePathFor(source, file);
  if (basePath === null) {
    return { found: false };
  }
  for (const suffix of CANDIDATE_SUFFIXES) {
    const candidate = `${basePath}${suffix}`;
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return { found: true, path: candidate };
    }
  }
  return { found: false };
}
