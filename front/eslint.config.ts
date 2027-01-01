import { fileURLToPath } from 'node:url';
import eslintComments from '@eslint-community/eslint-plugin-eslint-comments';
import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import type { Linter } from 'eslint';
import { defineConfig } from 'eslint/config';
import i18next from 'eslint-plugin-i18next';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/** Resolver propio del alias `@/` y de las rutas relativas `.ts`/`.tsx` (ver el fichero). */
const IMPORT_RESOLVER = fileURLToPath(new URL('./eslint-import-resolver.ts', import.meta.url));

/** Ficheros de código de `src/` (y de las raíces de prueba de `tests/lint/`). */
const SRC_FILES = ['**/src/**/*.{ts,tsx}'];

/**
 * Capas de `src/` (design D1). Cada capa es un elemento; `features/*` captura el nombre de la
 * funcionalidad, de modo que importar dentro de la misma funcionalidad es interno y entre dos
 * funcionalidades distintas es una dependencia entre elementos.
 */
const LAYERS = [
  { type: 'app', pattern: 'src/app' },
  { type: 'api', pattern: 'src/api' },
  { type: 'auth', pattern: 'src/auth' },
  { type: 'features', pattern: 'src/features/*', capture: ['feature'] },
  { type: 'components', pattern: 'src/components' },
  { type: 'i18n', pattern: 'src/i18n' },
  { type: 'lib', pattern: 'src/lib' },
  { type: 'test', pattern: 'src/test' },
];

/** Matriz de dependencias permitidas entre capas (design D1). Todo lo demás se prohíbe. */
const ALLOWED: Record<string, string[]> = {
  app: ['app', 'api', 'auth', 'features', 'components', 'i18n', 'lib'],
  features: ['api', 'auth', 'components', 'i18n', 'lib'],
  auth: ['api', 'i18n', 'lib'],
  components: ['i18n', 'lib'],
  api: ['lib'],
  i18n: [],
  lib: [],
  test: ['app', 'api', 'auth', 'components', 'i18n', 'lib'],
};

const BOUNDARY_POLICIES = [
  ...Object.entries(ALLOWED).map(([from, to]) => ({
    from: { element: { type: from } },
    allow: { to: { element: { types: to } } },
  })),
  // `main.tsx` arranca la aplicación: monta `app` e inicializa `i18n`.
  {
    from: { file: { categories: 'main' } },
    allow: { to: { element: { types: ['app', 'i18n'] } } },
  },
  // Solo los tests (`*.test.ts(x)`) pueden importar los helpers de `test/`, además de lo de su capa.
  {
    from: { file: { categories: 'test' } },
    allow: { to: { element: { type: 'test' } } },
  },
];

/** Construcciones prohibidas (design D3) que se activan en cada zona del código. */
type Forbidden = {
  /** Globales `localStorage` y `sessionStorage` (solo se permiten en `lib/displayStorage`). */
  storage: boolean;
  console: boolean;
  fetch: boolean;
  dates: boolean;
  exportDefault: boolean;
  firebase: boolean;
  openapiFetch: boolean;
};

const STORAGE_MESSAGE =
  'No uses el almacenamiento del navegador directamente: la sesión la gestiona el SDK de Firebase (en auth/) y los datos de visualización se guardan con las funciones de lib/displayStorage (nunca tokens, datos personales ni datos de un Servicio).';

/** Reglas nativas de ESLint para las construcciones prohibidas, con mensajes que nombran la alternativa. */
function forbiddenRules(forbidden: Forbidden): Linter.RulesRecord {
  const globals = [];
  if (forbidden.storage) {
    globals.push(
      { name: 'localStorage', message: STORAGE_MESSAGE },
      { name: 'sessionStorage', message: STORAGE_MESSAGE },
    );
  }
  if (forbidden.console) {
    globals.push({
      name: 'console',
      message:
        'No uses console en la aplicación: muestra los errores en la interfaz con textos de i18n y nunca registres tokens ni datos personales.',
    });
  }
  if (forbidden.fetch) {
    globals.push({
      name: 'fetch',
      message:
        'Las llamadas HTTP van por el cliente generado de api/ (api/client.ts y los hooks de TanStack Query de api/).',
    });
  }

  const syntax = [
    {
      selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
      message:
        'No uses dangerouslySetInnerHTML: renderiza el contenido como texto JSX, que React escapa.',
    },
  ];
  if (forbidden.exportDefault) {
    syntax.push({
      selector: 'ExportDefaultDeclaration',
      message: 'Usa exportaciones con nombre (export function X) en lugar de export default.',
    });
  }
  if (forbidden.dates) {
    const message =
      'Las fechas se manejan con las utilidades de lib/ (zona Europe/Madrid), no con new Date() ni Date.now().';
    syntax.push(
      { selector: "NewExpression[callee.name='Date']", message },
      { selector: "MemberExpression[object.name='Date'][property.name='now']", message },
    );
  }

  const importPatterns = [];
  if (forbidden.firebase) {
    importPatterns.push({
      group: ['firebase', 'firebase/*'],
      message: 'Firebase solo se importa en auth/: usa la sesión y los hooks que expone auth/.',
    });
  }
  if (forbidden.openapiFetch) {
    importPatterns.push({
      group: ['openapi-fetch'],
      message: 'openapi-fetch solo se usa en api/: importa el cliente o los hooks de api/.',
    });
  }

  return {
    'no-restricted-globals': ['error', ...globals],
    // `window.localStorage` y `window.sessionStorage` se prohíben en todas partes: el módulo de
    // datos de visualización usa los globales.
    'no-restricted-properties': [
      'error',
      { object: 'window', property: 'localStorage', message: STORAGE_MESSAGE },
      { object: 'window', property: 'sessionStorage', message: STORAGE_MESSAGE },
    ],
    'no-restricted-syntax': ['error', ...syntax],
    'no-restricted-imports':
      importPatterns.length > 0 ? ['error', { patterns: importPatterns }] : 'off',
  };
}

/** Todo el código: sin almacenamiento del navegador, sin console, sin HTML sin escapar ni export default. */
const ANYWHERE: Forbidden = {
  storage: true,
  console: true,
  fetch: false,
  dates: false,
  exportDefault: true,
  firebase: false,
  openapiFetch: false,
};

/** Código de `src/`: además, fetch solo en api/ y test/, fechas solo en lib/, Firebase solo en auth/ y openapi-fetch solo en api/. */
const IN_SRC: Forbidden = {
  ...ANYWHERE,
  fetch: true,
  dates: true,
  firebase: true,
  openapiFetch: true,
};

export default defineConfig(
  {
    ignores: [
      'dist',
      'node_modules',
      'playwright-report',
      'test-results',
      'coverage',
      'tests/lint/__fixtures__',
      // Cliente generado desde el contrato (pnpm generate:api): no se edita ni se lintea.
      'src/api/schema.gen.ts',
    ],
  },
  {
    files: ['**/*.{ts,tsx}'],
    // Una directiva eslint-disable que no desactiva nada también falla (design D5).
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'eslint-comments': eslintComments },
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      reactHooks.configs.flat.recommended,
    ],
    languageOptions: {
      ecmaVersion: 2022,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-ignore': true,
          'ts-expect-error': 'allow-with-description',
          minimumDescriptionLength: 10,
        },
      ],
      ...forbiddenRules(ANYWHERE),
      // Desactivaciones controladas (design D5): siempre justificadas y nunca de reglas de arquitectura.
      'eslint-comments/require-description': ['error', { ignore: [] }],
      'eslint-comments/no-restricted-disable': ['error', 'boundaries/*', 'i18next/*'],
    },
  },
  // Construcciones prohibidas por zona (design D3). El último bloque que coincide fija las opciones.
  { files: ['scripts/**/*.ts'], rules: forbiddenRules({ ...ANYWHERE, console: false }) },
  { files: SRC_FILES, rules: forbiddenRules(IN_SRC) },
  {
    files: ['**/src/api/**'],
    rules: forbiddenRules({ ...IN_SRC, fetch: false, openapiFetch: false }),
  },
  { files: ['**/src/test/**'], rules: forbiddenRules({ ...IN_SRC, fetch: false }) },
  { files: ['**/src/auth/**'], rules: forbiddenRules({ ...IN_SRC, firebase: false }) },
  { files: ['**/src/lib/**'], rules: forbiddenRules({ ...IN_SRC, dates: false }) },
  // Datos de visualización (ADR 0005): el único módulo que toca el almacenamiento del navegador, y
  // su test, que necesita prepararlo e inspeccionarlo.
  {
    files: ['**/src/lib/displayStorage.ts', '**/src/lib/displayStorage.test.ts'],
    rules: forbiddenRules({ ...IN_SRC, dates: false, storage: false }),
  },
  // Las herramientas exigen export default en su configuración.
  {
    files: ['vite.config.ts', 'eslint.config.ts', 'playwright.config.ts'],
    rules: forbiddenRules({ ...ANYWHERE, exportDefault: false }),
  },
  // Textos visibles solo desde i18n (design D4): texto JSX y atributos visibles o accesibles.
  {
    files: ['**/src/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': [
        'error',
        {
          mode: 'jsx-only',
          'jsx-attributes': { include: ['aria-label', 'title', 'placeholder', 'alt'] },
          message:
            'Texto visible literal: muévelo a src/i18n/es.json y muéstralo con t() de react-i18next',
        },
      ],
    },
  },
  // Estructura por capas y fronteras entre capas (design D1 y D2).
  {
    files: SRC_FILES,
    plugins: { boundaries },
    settings: {
      'import/resolver': { [IMPORT_RESOLVER]: {} },
      'boundaries/elements': LAYERS,
      'boundaries/files': [
        { pattern: '**/src/main.tsx', category: 'main' },
        { pattern: '**/src/*.d.ts', category: 'declaration' },
        { pattern: '**/*.test.{ts,tsx}', category: 'test' },
      ],
    },
    rules: {
      'boundaries/no-unknown-files': 'error',
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          message:
            'La capa «{{ from.element.types.[0] }}» no puede importar de «{{ to.element.types.[0] }}» ({{ to.element.path }}). Revisa la matriz de capas de front/AGENTS.md: lo compartido entre funcionalidades va a components/ o lib/.',
          policies: BOUNDARY_POLICIES,
        },
      ],
    },
  },
);
