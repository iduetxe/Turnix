// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { lintFixtures, ruleIds, type LintResults } from './lintFixtures';

const BOUNDARY_RULE = 'boundaries/dependencies';
const UNKNOWN_FILE_RULE = 'boundaries/no-unknown-files';

const FILES = {
  // Destinos reales de las importaciones.
  'src/api/client.ts': 'export const client = 1;\n',
  'src/components/Button.tsx': 'export function Button() {\n  return null;\n}\n',
  'src/lib/config.ts': 'export const config = 1;\n',
  'src/i18n/keys.ts': 'export const key = 1;\n',
  'src/test/renderWithProviders.tsx': 'export const renderWithProviders = 1;\n',
  'src/features/roster-editor/RosterGrid.tsx': 'export const RosterGrid = 1;\n',
  // (a) fichero fuera de las capas
  'src/utils/format.ts': 'export const format = 1;\n',
  // (b) una funcionalidad importa de otra
  'src/features/requests/RequestForm.tsx':
    "import { RosterGrid } from '@/features/roster-editor/RosterGrid';\n\nexport const RequestForm = RosterGrid;\n",
  // (c) components importa de api
  'src/components/Card.tsx':
    "import { client } from '@/api/client';\n\nexport const Card = client;\n",
  // (d) lib importa de features
  'src/lib/dates.ts':
    "import { HomePage } from '@/features/home/HomePage';\n\nexport const dates = HomePage;\n",
  // (e) producción importa de test/
  'src/features/home/useStatus.ts':
    "import { renderWithProviders } from '@/test/renderWithProviders';\n\nexport const useStatus = renderWithProviders;\n",
  // (f) importaciones permitidas
  'src/features/home/HomePage.tsx': [
    "import { Button } from '@/components/Button';",
    "import { key } from '@/i18n/keys';",
    "import { config } from '@/lib/config';",
    "import { useStatus } from './useStatus';",
    '',
    'export const HomePage = [Button, key, config, useStatus];',
    '',
  ].join('\n'),
  'src/features/home/HomePage.test.tsx': [
    "import { renderWithProviders } from '@/test/renderWithProviders';",
    "import { HomePage } from './HomePage';",
    '',
    'export const used = [renderWithProviders, HomePage];',
    '',
  ].join('\n'),
};

describe('fronteras entre capas (eslint-plugin-boundaries)', () => {
  let results: LintResults;

  beforeAll(async () => {
    results = await lintFixtures('boundaries', FILES);
  }, 60_000);

  it('reporta no-unknown-files cuando un fichero está fuera de las capas (src/utils)', () => {
    expect(ruleIds(results, 'src/utils/format.ts')).toContain(UNKNOWN_FILE_RULE);
  });

  it('reporta frontera cuando una funcionalidad importa de otra', () => {
    expect(ruleIds(results, 'src/features/requests/RequestForm.tsx')).toContain(BOUNDARY_RULE);
  });

  it('reporta frontera cuando components importa de api', () => {
    expect(ruleIds(results, 'src/components/Card.tsx')).toContain(BOUNDARY_RULE);
  });

  it('reporta frontera cuando lib importa de features', () => {
    expect(ruleIds(results, 'src/lib/dates.ts')).toContain(BOUNDARY_RULE);
  });

  it('reporta frontera cuando código de producción importa de test/', () => {
    expect(ruleIds(results, 'src/features/home/useStatus.ts')).toContain(BOUNDARY_RULE);
  });

  it('el mensaje de frontera está en español y remite a la matriz de capas', () => {
    const message = results['src/components/Card.tsx']?.find(
      (item) => item.ruleId === BOUNDARY_RULE,
    )?.message;
    expect(message).toContain('components');
    expect(message).toContain('api');
    expect(message).toContain('front/AGENTS.md');
  });

  it('no reporta fronteras ni estructura cuando features/home importa de components, i18n, lib y su test de test/', () => {
    for (const file of ['src/features/home/HomePage.tsx', 'src/features/home/HomePage.test.tsx']) {
      const ids = ruleIds(results, file);
      expect(ids).not.toContain(BOUNDARY_RULE);
      expect(ids).not.toContain(UNKNOWN_FILE_RULE);
    }
  });
});
