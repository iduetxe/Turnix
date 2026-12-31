/**
 * Presupuesto de bundle: el JS que se carga al abrir la aplicación (la entrada `index.html` y sus
 * imports estáticos, no los dinámicos) no puede superar 250 kB con gzip. Se ejecuta al final de
 * `pnpm build` y lee el manifiesto de Vite (`dist/.vite/manifest.json`).
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

/** Entrada del manifiesto de Vite (`build.manifest: true`). */
export type ViteManifestChunk = {
  file: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  css?: string[];
};

export type ViteManifest = Record<string, ViteManifestChunk>;

export type BundleCheck = { ok: boolean; message: string };

const ENTRY = 'index.html';
const KB = 1024;
export const BUNDLE_LIMIT_BYTES = 250 * KB;

/** Ficheros JS de la carga inicial: la entrada y sus imports estáticos transitivos, sin repetir. */
export function initialJsFiles(manifest: ViteManifest): string[] {
  if (!(ENTRY in manifest)) {
    throw new Error(`El manifiesto de Vite no tiene la entrada ${ENTRY}.`);
  }
  const visited = new Set<string>();
  const files: string[] = [];
  const pending = [ENTRY];
  while (pending.length > 0) {
    const key = pending.shift();
    if (key === undefined || visited.has(key)) {
      continue;
    }
    visited.add(key);
    const chunk = manifest[key];
    if (chunk === undefined) {
      continue;
    }
    files.push(chunk.file);
    pending.push(...(chunk.imports ?? []));
  }
  return files;
}

function formatKb(bytes: number): string {
  return String(Math.round((bytes / KB) * 10) / 10);
}

/** Compara el tamaño gzip del JS inicial con el límite. */
export function checkBundleSize(gzipBytes: number, limitBytes = BUNDLE_LIMIT_BYTES): BundleCheck {
  return {
    ok: gzipBytes <= limitBytes,
    message: `JS inicial: ${formatKb(gzipBytes)} kB gzip (límite ${formatKb(limitBytes)} kB)`,
  };
}

function main(): void {
  const distDir = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist');
  const manifest = JSON.parse(
    readFileSync(join(distDir, '.vite', 'manifest.json'), 'utf8'),
  ) as ViteManifest;
  const total = initialJsFiles(manifest).reduce(
    (sum, file) => sum + gzipSync(readFileSync(join(distDir, file))).length,
    0,
  );
  const result = checkBundleSize(total);
  if (!result.ok) {
    console.error(result.message);
    process.exit(1);
  }
  console.log(result.message);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
