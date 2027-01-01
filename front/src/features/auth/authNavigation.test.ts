import { describe, expect, it } from 'vitest';
import { isExpiredFrom, redirectTargetFrom } from './authNavigation';

describe('redirectTargetFrom', () => {
  it('devuelve la ruta con query y fragmento cuando state.from es una ruta interna', () => {
    expect(
      redirectTargetFrom({ from: { pathname: '/catalogo-ui', search: '?a=1', hash: '#b' } }),
    ).toBe('/catalogo-ui?a=1#b');
  });

  it.each([
    ['sin state', undefined],
    ['sin from', { reason: 'expired' }],
    ['con from que no es un objeto', { from: '/catalogo-ui' }],
    ['con una URL de otro origen', { from: { pathname: 'https://malicioso.example.com' } }],
    ['con una ruta que empieza por //', { from: { pathname: '//malicioso.example.com' } }],
    ['con la propia pantalla de acceso', { from: { pathname: '/login' } }],
  ])('devuelve la portada %s', (_case, state) => {
    expect(redirectTargetFrom(state)).toBe('/');
  });
});

describe('isExpiredFrom', () => {
  it('devuelve true cuando state.reason es expired', () => {
    expect(isExpiredFrom({ reason: 'expired' })).toBe(true);
  });

  it.each([undefined, null, {}, { reason: 'otro' }])('devuelve false con %j', (state) => {
    expect(isExpiredFrom(state)).toBe(false);
  });
});
