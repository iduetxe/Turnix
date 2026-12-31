import { describe, expect, it } from 'vitest';
import { isValidEmail } from './email';

describe('isValidEmail', () => {
  it.each(['ana.garcia@example.com', '  ana.garcia@example.com  '])(
    'acepta %j cuando tiene usuario, @ y dominio',
    (email) => {
      expect(isValidEmail(email)).toBe(true);
    },
  );

  it.each(['', '   ', 'ana.garcia@', '@example.com', 'ana garcia@example.com', 'ana.garcia'])(
    'rechaza %j cuando no es un email bien formado',
    (email) => {
      expect(isValidEmail(email)).toBe(false);
    },
  );
});
