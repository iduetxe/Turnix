import { QueryClient } from '@tanstack/react-query';

type QueryClientOptions = {
  /** Reintentos de las queries: los tests usan `false` para ver el error al momento. */
  retry?: boolean | number;
};

/** Crea el `QueryClient` de la aplicación. Cada llamada devuelve uno nuevo (uno por test). */
export function createQueryClient({ retry = 1 }: QueryClientOptions = {}): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry } } });
}
