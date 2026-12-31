// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { lintFixtures, ruleIds, type LintResults } from './lintFixtures';

const FILES = {
  'src/features/roster-editor/RosterGrid.ts': 'export const RosterGrid = 1;\n',
  // (a) desactivar sin justificar
  'src/lib/unjustified.ts': [
    'async function load(): Promise<void> {',
    '  await Promise.resolve();',
    '}',
    '',
    'export function start(): void {',
    '  // eslint-disable-next-line @typescript-eslint/no-floating-promises',
    '  load();',
    '}',
    '',
  ].join('\n'),
  // (b) desactivar una regla de arquitectura, aunque se justifique
  'src/features/requests/RequestForm.ts': [
    '// eslint-disable-next-line boundaries/dependencies -- lo necesito',
    "import { RosterGrid } from '@/features/roster-editor/RosterGrid';",
    '',
    'export const RequestForm = RosterGrid;',
    '',
  ].join('\n'),
  // (c) directiva que no desactiva nada
  'src/lib/unused.ts': [
    '// eslint-disable-next-line @typescript-eslint/no-floating-promises -- ya no hace falta',
    'export const value = 1;',
    '',
  ].join('\n'),
};

describe('desactivaciones controladas (eslint-comments)', () => {
  let results: LintResults;

  beforeAll(async () => {
    results = await lintFixtures('disable-directives', FILES);
  }, 60_000);

  it('exige justificación tras -- en un eslint-disable', () => {
    expect(ruleIds(results, 'src/lib/unjustified.ts')).toContain(
      'eslint-comments/require-description',
    );
  });

  it('impide desactivar una regla de fronteras aunque se justifique', () => {
    expect(ruleIds(results, 'src/features/requests/RequestForm.ts')).toContain(
      'eslint-comments/no-restricted-disable',
    );
  });

  it('reporta como error una directiva que no desactiva nada', () => {
    const unused = (results['src/lib/unused.ts'] ?? []).filter((message) =>
      message.message.startsWith('Unused eslint-disable directive'),
    );
    expect(unused).toHaveLength(1);
    expect(unused[0]?.severity).toBe(2);
  });
});
