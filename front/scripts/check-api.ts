/**
 * Comprueba que el cliente de API versionado (`src/api/schema.gen.ts`) coincide con el que genera
 * el contrato actual (`../docs/contracts/openapi.yaml`). Se ejecuta con `pnpm check:api` desde `pnpm lint`.
 *
 * Genera el cliente en un directorio temporal con el mismo comando y el mismo formato que
 * `pnpm generate:api` y lo compara byte a byte con el versionado.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type CheckResult = { ok: true } | { ok: false; message: string };

const FRONT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONTRACT = resolve(FRONT_DIR, '..', 'docs', 'contracts', 'openapi.yaml');
const CLIENT = join(FRONT_DIR, 'src', 'api', 'schema.gen.ts');

/** Compara el cliente generado a partir del contrato con el versionado. */
export function compareGeneratedClient(generated: string, committed: string): CheckResult {
  if (generated === committed) {
    return { ok: true };
  }
  return {
    ok: false,
    message:
      'El cliente de API (src/api/schema.gen.ts) no coincide con docs/contracts/openapi.yaml. ' +
      'Ejecuta `pnpm generate:api` y añade el resultado al commit. No edites el cliente generado a mano.',
  };
}

async function generateFromContract(): Promise<string> {
  const workDir = mkdtempSync(join(tmpdir(), 'turnix-check-api-'));
  try {
    const output = join(workDir, 'schema.gen.ts');
    const bin = join(FRONT_DIR, 'node_modules', '.bin', 'openapi-typescript');
    const result = spawnSync(bin, [CONTRACT, '-o', output], { encoding: 'utf8' });
    if (result.status !== 0) {
      throw new Error(`openapi-typescript falló:\n${result.stderr}`);
    }
    // Mismo formato que `prettier --write src/api/schema.gen.ts` en `pnpm generate:api`.
    const prettier = await import('prettier');
    const options = (await prettier.resolveConfig(CLIENT)) ?? {};
    return await prettier.format(readFileSync(output, 'utf8'), { ...options, filepath: CLIENT });
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const result = compareGeneratedClient(await generateFromContract(), readFileSync(CLIENT, 'utf8'));
  if (!result.ok) {
    console.error(result.message);
    process.exit(1);
  }
  console.log('Cliente de API al día con docs/contracts/openapi.yaml.');
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
