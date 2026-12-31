import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint, type Linter } from 'eslint';

/** Raíz de `front/`: la configuración real de ESLint (`eslint.config.ts`) vive aquí. */
export const FRONT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Directorio de fixtures generadas (ignorado por git, ESLint, Prettier, tsc y la cobertura). */
const FIXTURES_DIR = join(FRONT_DIR, 'tests', 'lint', '__fixtures__');

/** Ficheros de una raíz de prueba: ruta relativa a la raíz → contenido. */
export type FixtureFiles = Record<string, string>;

/** Mensajes de ESLint por ruta relativa a la raíz de prueba. */
export type LintResults = Record<string, Linter.LintMessage[]>;

const FIXTURE_TSCONFIG = {
  compilerOptions: {
    target: 'ES2022',
    lib: ['ES2022', 'DOM', 'DOM.Iterable'],
    module: 'ESNext',
    moduleResolution: 'bundler',
    jsx: 'react-jsx',
    types: [],
    resolveJsonModule: true,
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    paths: { '@/*': ['./src/*'] },
  },
  include: ['**/*.ts', '**/*.tsx'],
};

/**
 * Escribe una raíz de prueba (`tests/lint/__fixtures__/<suite>/`) con su `tsconfig.json` y los ficheros
 * indicados, y ejecuta sobre ellos ESLint con la configuración real de `front/`.
 * Las importaciones se resuelven contra los ficheros escritos, como en el código real.
 */
export async function lintFixtures(suite: string, files: FixtureFiles): Promise<LintResults> {
  const root = join(FIXTURES_DIR, suite);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'tsconfig.json'), JSON.stringify(FIXTURE_TSCONFIG, null, 2));
  for (const [relativePath, content] of Object.entries(files)) {
    const absolutePath = join(root, relativePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, content);
  }

  // `ignore: false`: las fixtures están ignoradas en el lint normal (`pnpm lint`), no aquí.
  const eslint = new ESLint({ cwd: FRONT_DIR, ignore: false });
  const relativePaths = Object.keys(files);
  const results = await eslint.lintFiles(relativePaths.map((path) => join(root, path)));

  const byFile: LintResults = {};
  for (const result of results) {
    const relativePath = result.filePath.slice(root.length + 1);
    byFile[relativePath] = result.messages;
  }
  return byFile;
}

/** Identificadores de regla reportados en un fichero (los errores de parseo aparecen como `null`). */
export function ruleIds(results: LintResults, file: string): (string | null)[] {
  return (results[file] ?? []).map((message) => message.ruleId);
}

/** Mensajes reportados en un fichero para una regla concreta. */
export function messagesFor(results: LintResults, file: string, ruleId: string): string[] {
  return (results[file] ?? [])
    .filter((message) => message.ruleId === ruleId)
    .map((message) => message.message);
}

/** Ejecuta ESLint con la configuración real sobre ficheros reales de `front/` (rutas relativas). */
export async function lintFrontFiles(relativePaths: string[]): Promise<LintResults> {
  const eslint = new ESLint({ cwd: FRONT_DIR });
  const results = await eslint.lintFiles(relativePaths.map((path) => join(FRONT_DIR, path)));
  const byFile: LintResults = {};
  for (const result of results) {
    byFile[result.filePath.slice(FRONT_DIR.length + 1)] = result.messages;
  }
  return byFile;
}
