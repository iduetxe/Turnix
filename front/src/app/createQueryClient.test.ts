import { describe, expect, it } from 'vitest';
import { createQueryClient } from './createQueryClient';

describe('createQueryClient', () => {
  it('crea un QueryClient nuevo en cada llamada', () => {
    expect(createQueryClient()).not.toBe(createQueryClient());
  });

  it('desactiva los reintentos cuando se pide retry: false (tests)', () => {
    const client = createQueryClient({ retry: false });

    expect(client.getDefaultOptions().queries?.retry).toBe(false);
  });

  it('no reintenta más de una vez por defecto', () => {
    const client = createQueryClient();

    expect(client.getDefaultOptions().queries?.retry).toBe(1);
  });
});
