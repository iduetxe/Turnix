import { describe, expect, it } from 'vitest';
import { getInitials } from './initials';

describe('getInitials', () => {
  it.each([
    { name: 'Ana García', initials: 'AG' },
    { name: 'Nerea Campos Ruiz', initials: 'NC' },
    { name: 'ana', initials: 'A' },
    { name: '  luis   pérez ', initials: 'LP' },
    { name: '', initials: '' },
    { name: '   ', initials: '' },
  ])('devuelve «$initials» cuando el nombre es «$name»', ({ name, initials }) => {
    expect(getInitials(name)).toBe(initials);
  });
});
