// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import {
  lintFixtures,
  lintFrontFiles,
  messagesFor,
  ruleIds,
  type LintResults,
} from './lintFixtures';

const FILES = {
  // (a) almacenamiento del navegador
  'src/features/home/storage.ts': [
    'export function save(value: string): void {',
    "  localStorage.setItem('token', value);",
    '}',
    '',
    'export const session = window.sessionStorage;',
    '',
  ].join('\n'),
  // (b) console
  'src/components/Logger.ts': [
    'export function log(user: string): void {',
    '  console.log(user);',
    '}',
    '',
  ].join('\n'),
  // (c) HTML sin escapar
  'src/components/Html.tsx': [
    'export function Html({ html }: { html: string }) {',
    '  return <div dangerouslySetInnerHTML={{ __html: html }} />;',
    '}',
    '',
  ].join('\n'),
  // (d) fetch fuera y dentro de api/
  'src/features/home/useStatus.ts': [
    'export async function load(): Promise<Response> {',
    "  return fetch('/api/v1/ping');",
    '}',
    '',
  ].join('\n'),
  'src/api/raw.ts': [
    'export async function load(): Promise<Response> {',
    "  return fetch('/api/v1/ping');",
    '}',
    '',
  ].join('\n'),
  // (e) Firebase fuera y dentro de auth/
  'src/features/home/session.ts': "export { getAuth } from 'firebase/auth';\n",
  'src/auth/session.ts': "export { getAuth } from 'firebase/auth';\n",
  // (f) fechas fuera y dentro de lib/
  'src/features/home/today.ts': [
    'export const today = new Date();',
    'export const now = Date.now();',
    '',
  ].join('\n'),
  'src/lib/dates.ts': [
    'export const today = new Date();',
    'export const now = Date.now();',
    "export const zone = localStorage.getItem('zona');",
    "export const tabZone = sessionStorage.getItem('zona');",
    '',
  ].join('\n'),
  // (g) export default
  'src/components/Button.tsx': [
    'export default function Button() {',
    '  return null;',
    '}',
    '',
  ].join('\n'),
  // (h) @ts-ignore
  'src/lib/ignore.ts': ['// @ts-ignore', 'export const value: number = 1;', ''].join('\n'),
  // any explícito
  'src/lib/untyped.ts': 'export function parse(value: any): string {\n  return String(value);\n}\n',
  // (i) openapi-fetch fuera y dentro de api/
  'src/features/home/client.ts': "export { default as createClient } from 'openapi-fetch';\n",
  'src/api/client.ts': "export { default as createClient } from 'openapi-fetch';\n",
  // (j) almacenamiento del navegador: solo en el módulo de datos de visualización de lib/ y su test
  'src/lib/displayStorage.ts': [
    'export function read(): string | null {',
    "  return localStorage.getItem('turnix.displayPreferences');",
    '}',
    '',
    'export function write(value: string): void {',
    "  localStorage.setItem('turnix.displayPreferences', value);",
    '}',
    '',
    'export function readTab(): string | null {',
    "  return sessionStorage.getItem('turnix.displayPreferences');",
    '}',
    '',
    'export const persistent = window.localStorage;',
    'export const perTab = window.sessionStorage;',
    '',
  ].join('\n'),
  'src/lib/displayStorage.test.ts': [
    'export function reset(): void {',
    '  localStorage.clear();',
    '}',
    '',
  ].join('\n'),
  'src/app/Sidebar.tsx': [
    'export function rememberMenu(): string | null {',
    "  sessionStorage.setItem('menu', 'plegado');",
    "  return localStorage.getItem('menu');",
    '}',
    '',
  ].join('\n'),
};

/** Comprueba que el mensaje está en español y nombra la alternativa. */
function expectSpanishWithAlternative(messages: string[], alternative: string): void {
  expect(messages.length).toBeGreaterThan(0);
  for (const message of messages) {
    expect(message).toContain(alternative);
  }
}

describe('construcciones prohibidas (reglas nativas de ESLint)', () => {
  let results: LintResults;

  beforeAll(async () => {
    results = await lintFixtures('forbidden', FILES);
  }, 60_000);

  it('reporta localStorage.setItem y window.sessionStorage en features/', () => {
    const file = 'src/features/home/storage.ts';
    expectSpanishWithAlternative(messagesFor(results, file, 'no-restricted-globals'), 'Firebase');
    expectSpanishWithAlternative(
      messagesFor(results, file, 'no-restricted-properties'),
      'Firebase',
    );
  });

  it('no reporta localStorage ni sessionStorage en lib/displayStorage.ts ni en su test', () => {
    for (const file of ['src/lib/displayStorage.ts', 'src/lib/displayStorage.test.ts']) {
      expect(results[file]).toBeDefined();
      expect(ruleIds(results, file)).not.toContain('no-restricted-globals');
    }
  });

  it('reporta window.localStorage y window.sessionStorage también en lib/displayStorage.ts', () => {
    const messages = messagesFor(results, 'src/lib/displayStorage.ts', 'no-restricted-properties');

    expect(messages).toHaveLength(2);
    expectSpanishWithAlternative(messages, 'lib/displayStorage');
  });

  it.each([
    { file: 'src/lib/dates.ts', rule: 'no-restricted-globals', count: 2 },
    { file: 'src/app/Sidebar.tsx', rule: 'no-restricted-globals', count: 2 },
    { file: 'src/features/home/storage.ts', rule: 'no-restricted-globals', count: 1 },
    { file: 'src/features/home/storage.ts', rule: 'no-restricted-properties', count: 1 },
  ])(
    'reporta el almacenamiento del navegador en $file ($rule) y nombra Firebase y lib/displayStorage',
    ({ file, rule, count }) => {
      const messages = messagesFor(results, file, rule);

      expect(messages).toHaveLength(count);
      expectSpanishWithAlternative(messages, 'Firebase');
      expectSpanishWithAlternative(messages, 'lib/displayStorage');
    },
  );

  it('reporta console.log en components/', () => {
    expectSpanishWithAlternative(
      messagesFor(results, 'src/components/Logger.ts', 'no-restricted-globals'),
      'i18n',
    );
  });

  it('reporta dangerouslySetInnerHTML', () => {
    expectSpanishWithAlternative(
      messagesFor(results, 'src/components/Html.tsx', 'no-restricted-syntax'),
      'texto JSX',
    );
  });

  it('reporta fetch en features/ y no en api/', () => {
    expectSpanishWithAlternative(
      messagesFor(results, 'src/features/home/useStatus.ts', 'no-restricted-globals'),
      'api/',
    );
    expect(ruleIds(results, 'src/api/raw.ts')).not.toContain('no-restricted-globals');
  });

  it('reporta firebase/auth en features/ y no en auth/', () => {
    expectSpanishWithAlternative(
      messagesFor(results, 'src/features/home/session.ts', 'no-restricted-imports'),
      'auth/',
    );
    expect(ruleIds(results, 'src/auth/session.ts')).not.toContain('no-restricted-imports');
  });

  it('reporta new Date() y Date.now() en features/ y no en lib/', () => {
    const messages = messagesFor(results, 'src/features/home/today.ts', 'no-restricted-syntax');
    expect(messages).toHaveLength(2);
    expectSpanishWithAlternative(messages, 'lib/');
    expect(ruleIds(results, 'src/lib/dates.ts')).not.toContain('no-restricted-syntax');
  });

  it('reporta export default en components/', () => {
    expectSpanishWithAlternative(
      messagesFor(results, 'src/components/Button.tsx', 'no-restricted-syntax'),
      'exportaciones con nombre',
    );
  });

  it('no reporta export default en vite.config.ts (la herramienta lo exige)', async () => {
    const real = await lintFrontFiles(['vite.config.ts']);
    expect(ruleIds(real, 'vite.config.ts')).not.toContain('no-restricted-syntax');
  }, 60_000);

  it('reporta // @ts-ignore', () => {
    expect(ruleIds(results, 'src/lib/ignore.ts')).toContain('@typescript-eslint/ban-ts-comment');
  });

  it('reporta any explícito', () => {
    expect(ruleIds(results, 'src/lib/untyped.ts')).toContain('@typescript-eslint/no-explicit-any');
  });

  it('reporta openapi-fetch fuera de api/ y no dentro', () => {
    expectSpanishWithAlternative(
      messagesFor(results, 'src/features/home/client.ts', 'no-restricted-imports'),
      'api/',
    );
    expect(ruleIds(results, 'src/api/client.ts')).not.toContain('no-restricted-imports');
  });
});
