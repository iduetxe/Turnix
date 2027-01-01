import type { QueryClient } from '@tanstack/react-query';
import { MY_SERVICES_QUERY_KEY, type ServiceSummary } from '@/api/services';
import { createQueryClient } from '@/app/createQueryClient';

/** UUID del servicio provisional que resuelve `useMyServices()` (en las tareas, `EJ`). */
export const EJ = '00000000-0000-4000-8000-000000000001';

/** UUID del servicio ficticio «Pediatría». */
export const S1 = '11111111-1111-4111-8111-111111111111';

/** UUID del servicio ficticio «Urgencias». */
export const S2 = '22222222-2222-4222-8222-222222222222';

/** Servicio que tiene todo usuario mientras la lista es provisional. */
export const EXAMPLE_SERVICE: ServiceSummary = { id: EJ, name: 'Servicio de ejemplo' };

/** Servicios ficticios para los tests con uno o varios servicios (opción `services`). */
export const PEDIATRICS: ServiceSummary = { id: S1, name: 'Pediatría' };
export const EMERGENCY: ServiceSummary = { id: S2, name: 'Urgencias' };

/**
 * `QueryClient` sin reintentos con la consulta de servicios ya fallida (para la opción
 * `queryClient`). Mientras la lista sea provisional no puede fallar por sí sola: aquí falla una
 * carga previa y no se repite al montar, así que «Reintentar» resuelve ya la lista real.
 */
export async function createQueryClientWithFailedServices(): Promise<QueryClient> {
  const queryClient = createQueryClient({ retry: false });
  queryClient.setQueryDefaults(MY_SERVICES_QUERY_KEY, { retryOnMount: false });
  await queryClient
    .query({
      queryKey: MY_SERVICES_QUERY_KEY,
      queryFn: (): Promise<ServiceSummary[]> =>
        Promise.reject(new Error('No se han podido cargar los servicios')),
    })
    .catch(() => undefined);
  return queryClient;
}
