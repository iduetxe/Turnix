// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { lintFixtures, messagesFor, ruleIds, type LintResults } from './lintFixtures';

const RULE = 'i18next/no-literal-string';

const FILES = {
  // (a) texto JSX literal
  'src/features/home/SaveButton.tsx': [
    'export function SaveButton() {',
    '  return <p>Guardar cambios</p>;',
    '}',
    '',
  ].join('\n'),
  // (b) atributo accesible literal
  'src/components/CloseButton.tsx': [
    'export function CloseButton() {',
    '  return <button type="button" aria-label="Cerrar" />;',
    '}',
    '',
  ].join('\n'),
  // (c) cadenas no visibles
  'src/components/Status.tsx': [
    'export function Status({ text }: { text: string }) {',
    '  return (',
    '    <p className="text-sm" role="status">',
    '      {text}',
    '    </p>',
    '  );',
    '}',
    '',
  ].join('\n'),
  // (d) los tests pueden usar literales
  'src/features/home/HomePage.test.tsx': [
    "import { screen } from '@testing-library/react';",
    '',
    "export const element = screen.getByText('Entorno: dev');",
    'export const node = <p>Entorno: dev</p>;',
    '',
  ].join('\n'),
};

describe('textos visibles solo desde i18n (eslint-plugin-i18next)', () => {
  let results: LintResults;

  beforeAll(async () => {
    results = await lintFixtures('i18n', FILES);
  }, 60_000);

  it('reporta texto JSX literal en features/ con un mensaje que remite a i18n', () => {
    const messages = messagesFor(results, 'src/features/home/SaveButton.tsx', RULE);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('i18n');
  });

  it('reporta aria-label literal', () => {
    expect(ruleIds(results, 'src/components/CloseButton.tsx')).toContain(RULE);
  });

  it('no reporta className ni role', () => {
    expect(ruleIds(results, 'src/components/Status.tsx')).not.toContain(RULE);
  });

  it('no reporta literales en los tests', () => {
    expect(ruleIds(results, 'src/features/home/HomePage.test.tsx')).not.toContain(RULE);
  });
});
