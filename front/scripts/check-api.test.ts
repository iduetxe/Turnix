// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compareGeneratedClient } from './check-api';

const GENERATED = 'export interface paths {\n  "/api/v1/ping": object;\n}\n';

describe('compareGeneratedClient', () => {
  it('devuelve éxito cuando el cliente versionado coincide con el generado', () => {
    expect(compareGeneratedClient(GENERATED, GENERATED)).toEqual({ ok: true });
  });

  it('devuelve error con el comando de regeneración cuando difieren', () => {
    const result = compareGeneratedClient(GENERATED, `${GENERATED}// editado a mano\n`);

    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.message).toContain('pnpm generate:api');
  });
});
