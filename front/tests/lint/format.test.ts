// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, resolveConfig } from 'prettier';
import { describe, expect, it } from 'vitest';
import { FRONT_DIR } from './lintFixtures';

type PackageJson = { scripts: Record<string, string> };

const pkg = JSON.parse(readFileSync(join(FRONT_DIR, 'package.json'), 'utf8')) as PackageJson;

describe('formato uniforme y cliente generado dentro de pnpm lint', () => {
  it('pnpm lint encadena ESLint, la comprobación de formato y la del cliente generado', () => {
    expect(pkg.scripts.lint).toBe('eslint . && pnpm format:check && pnpm check:api');
  });

  it('format:check falla indicando que se corrige con pnpm format', () => {
    expect(pkg.scripts['format:check']).toContain('prettier --check .');
    expect(pkg.scripts['format:check']).toContain('pnpm format');
  });

  it('Prettier con la configuración del proyecto rechaza un .tsx con la indentación alterada', async () => {
    const filepath = join(FRONT_DIR, 'src', 'features', 'home', 'Example.tsx');
    const options = { ...(await resolveConfig(filepath)), filepath };

    expect(await check('export const a = 1;\n', options)).toBe(true);
    expect(await check('export const a = 1;\n      export const b = 2;\n', options)).toBe(false);
  });
});
