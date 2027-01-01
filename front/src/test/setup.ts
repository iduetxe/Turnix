import '@testing-library/jest-dom/vitest';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { clearDisplayPreferences } from '@/lib/displayStorage';
import { server } from './msw/server';

// Sin red real: cualquier petición sin handler hace fallar el test.
beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});

afterEach(() => {
  server.resetHandlers();
  // Las preferencias de visualización se guardan en el navegador: cada test empieza sin ellas.
  clearDisplayPreferences();
});

afterAll(() => {
  server.close();
});

// Radix UI usa APIs del navegador que jsdom no implementa. Los dobles no hacen nada: el
// comportamiento real (posición, desplazamiento, captura del puntero) se verifica en los e2e.
if (typeof Element !== 'undefined') {
  if (!('ResizeObserver' in globalThis)) {
    class ResizeObserverDouble implements ResizeObserver {
      observe(): void {
        return undefined;
      }
      unobserve(): void {
        return undefined;
      }
      disconnect(): void {
        return undefined;
      }
    }
    Object.defineProperty(globalThis, 'ResizeObserver', {
      value: ResizeObserverDouble,
      configurable: true,
      writable: true,
    });
  }
  if (!('hasPointerCapture' in Element.prototype)) {
    Object.defineProperty(Element.prototype, 'hasPointerCapture', {
      value: () => false,
      configurable: true,
      writable: true,
    });
  }
  if (!('scrollIntoView' in Element.prototype)) {
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: () => undefined,
      configurable: true,
      writable: true,
    });
  }
}
